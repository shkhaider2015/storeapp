import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  ActorType,
  CancelReason,
  CouponPaymentRestriction,
  ErrorCode,
  InventoryMovementType,
  OrderStatus,
  PaymentAttemptStatus,
  PaymentFailure,
  PaymentMethod,
  PaymentRules,
  PaymentStatus,
} from '@storeapp/shared';
import type Redis from 'ioredis';
import { AppConfig } from '../../../core/config/app-config.service';
import { DomainError } from '../../../core/http/domain-error';
import { REDIS } from '../../../core/redis/redis.module';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { codProblem } from '../../cod/services/cod-rules';
import { PhoneRiskService } from '../../cod/services/phone-risk.service';
import { Coupon } from '../../coupons/entities/coupon.entity';
import { CouponsService } from '../../coupons/services/coupons.service';
import { InventoryService } from '../../inventory/services/inventory.service';
import { type Payment } from '../../payments/entities/payment.entity';
import { type GatewayResult } from '../../payments/providers/payment-provider.interface';
import {
  OPEN_ATTEMPT,
  PaymentAttemptsService,
} from '../../payments/services/payment-attempts.service';
import { PaymentGateway } from '../../payments/services/payment-gateway.service';
import { SettingsService } from '../../settings/settings.service';
import { OrderItem } from '../entities/order-item.entity';
import { type Order } from '../entities/order.entity';
import { OrderRiskService } from './order-risk.service';
import { OrderStatusService } from './order-status.service';

const SYSTEM: Actor = { type: ActorType.SYSTEM };

const isOpen = (payment: Payment) =>
  (OPEN_ATTEMPT as readonly PaymentAttemptStatus[]).includes(payment.status);

/**
 * What online payments do to their order (docs/03-state-machines.md §2). Only the gateway's
 * own answer to `verify` counts, whoever asked for it: a webhook, a job or the customer's
 * browser coming back. All of them end in `apply`, which does its work once.
 */
@Injectable()
export class OrderPaymentsService {
  private readonly logger = new Logger(OrderPaymentsService.name);

  constructor(
    private readonly tx: TransactionService,
    private readonly status: OrderStatusService,
    private readonly attempts: PaymentAttemptsService,
    private readonly gateway: PaymentGateway,
    private readonly coupons: CouponsService,
    private readonly inventory: InventoryService,
    private readonly phones: PhoneRiskService,
    private readonly risk: OrderRiskService,
    private readonly settings: SettingsService,
    private readonly config: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** A new attempt, in the transaction that wants it. Open its page after the commit. */
  createAttempt(tx: Tx, order: Order, actor: Actor): Promise<Payment> {
    return this.attempts.create(tx, order, this.gateway.name, actor);
  }

  /**
   * Opens the gateway's payment page and returns its address. Null when the gateway does not
   * open one; the order stays, and the customer can try again or pay on delivery.
   */
  async openPage(order: Order, attempt: Payment): Promise<string | null> {
    const page = await this.gateway
      .create(attempt, {
        reference: attempt.id,
        orderNumber: order.orderNumber,
        amount: attempt.amount,
        currency: attempt.currency,
        locale: order.locale,
        returnUrl: this.returnUrl(order),
      })
      .catch((err: unknown) => {
        if (isGatewayFailure(err)) return null;
        throw err;
      });

    return this.tx.run(async (tx) => {
      const current = await this.status.lock(tx.manager, order.id);
      const payment = await this.attempts.lock(tx.manager, attempt.id);
      if (payment.status !== PaymentAttemptStatus.CREATED) return null; // Closed meanwhile.
      if (page) {
        await this.attempts.move(tx, payment, 'REDIRECTED', SYSTEM, {
          ...page,
          initiatedAt: new Date(),
        });
        return page.redirectUrl;
      }
      await this.attempts.move(tx, payment, 'SESSION_FAILED', SYSTEM, {
        failureCode: PaymentFailure.SESSION_FAILED,
        completedAt: new Date(),
      });
      await this.noteFailure(tx, current, SYSTEM);
      return null;
    });
  }

  /** Asks the gateway about one attempt and applies the answer. */
  async verify(payment: Payment, actor: Actor): Promise<void> {
    const result = await this.gateway.verify(payment);
    if (result) await this.apply(payment.id, result, actor);
  }

  /** Every attempt the customer may just have paid. Throws when the gateway does not answer. */
  async verifyOpen(orderId: string, actor: Actor): Promise<void> {
    for (const payment of await this.attempts.findOpen(orderId)) await this.verify(payment, actor);
  }

  /**
   * The customer's page asks whether the payment arrived: at most one question to the gateway
   * in a few seconds, however often the page asks. Also after the order expired, for somebody
   * who paid on a page that was still open.
   */
  async check(order: Order): Promise<void> {
    if (
      order.paymentMethod !== PaymentMethod.ONLINE ||
      order.paymentStatus === PaymentStatus.PAID
    ) {
      return;
    }
    const first = await this.redis.set(
      `pay:check:${order.id}`,
      '1',
      'EX',
      PaymentRules.CUSTOMER_VERIFY_SECONDS,
      'NX',
    );
    if (!first) return;
    try {
      const latest = await this.attempts.latest(order.id);
      if (latest && latest.status !== PaymentAttemptStatus.FAILED)
        await this.verify(latest, SYSTEM);
    } catch (err) {
      // Logged with the call. The page asks again, and the job does too.
      if (!isGatewayFailure(err)) throw err;
    }
  }

  /** Applies what the gateway said. Safe to repeat, and in any order. */
  async apply(paymentId: string, result: GatewayResult, actor: Actor): Promise<void> {
    if (result.status === 'PENDING') return;
    const found = await this.attempts.find(paymentId);
    if (!found) return;
    const alert = await this.tx.run(async (tx) => {
      const order = await this.status.lock(tx.manager, found.orderId);
      const payment = await this.attempts.lock(tx.manager, paymentId);
      if (payment.status === PaymentAttemptStatus.SUCCEEDED) return null;
      return result.status === 'SUCCEEDED'
        ? this.succeeded(tx, order, payment, result, actor)
        : this.failed(tx, order, payment, result, actor);
    });
    if (alert) {
      const { orderNumber, attemptNo, reason } = alert;
      this.logger.error({ paymentId, orderNumber, reason }, 'A payment needs a person');
      Sentry.captureMessage(
        `Payment ${orderNumber}/${attemptNo} needs a person: ${reason}`,
        'error',
      );
    }
  }

  /** A new attempt within the same window (docs/11-workflows.md §2). Returns the page. */
  async retry(orderId: string, actor: Actor): Promise<string> {
    await this.verifyOpen(orderId, actorOf(actor));
    const { order, attempt } = await this.tx.run(async (tx) => {
      const order = await this.status.lock(tx.manager, orderId);
      assertPayable(order);
      await this.attempts.closeOpen(tx, orderId, actor);
      return { order, attempt: await this.createAttempt(tx, order, actor) };
    });
    const page = await this.openPage(order, attempt);
    if (page) return page;
    throw new DomainError(
      ErrorCode.PAYMENT_PROVIDER_FAILED,
      'The payment service does not answer. Try again in a moment.',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }

  /** Pays on delivery instead. No second code: the phone was proved at checkout. */
  async switchToCod(orderId: string, actor: Actor): Promise<void> {
    try {
      await this.verifyOpen(orderId, actorOf(actor));
    } catch (err) {
      // Cash on delivery must work while the gateway is down. A payment that arrives after
      // all is noticed and given back.
      if (!isGatewayFailure(err)) throw err;
    }
    const settings = await this.settings.get();
    await this.tx.run(async (tx) => {
      const { manager } = tx;
      const order = await this.status.lock(manager, orderId);
      assertPayable(order);
      if (order.couponId) {
        const { paymentMethodRestriction } = await manager.findOneByOrFail(Coupon, {
          id: order.couponId,
        });
        if (paymentMethodRestriction === CouponPaymentRestriction.ONLINE) {
          throw DomainError.conflict(
            ErrorCode.COUPON_PAYMENT_METHOD,
            'The coupon of this order is for online payments',
          );
        }
      }
      const total = order.total - order.codFee + settings.codFee;
      const blocked = await this.phones.isBlocked(order.contactPhoneE164, manager);
      const problem = codProblem(settings, { amount: total, blocked });
      if (problem) throw codNotAvailable(problem);

      await this.attempts.closeOpen(tx, orderId, actor);
      await this.status.movePayment(tx, order, 'SWITCH_TO_COD', actor);
      await this.status.move(tx, order, 'SWITCH_TO_COD', actor);
      Object.assign(order, {
        paymentMethod: PaymentMethod.COD,
        codFee: settings.codFee,
        total,
        reservationExpiresAt: null,
      });
      Object.assign(order, await this.risk.assess(manager, order, settings));
      await manager.save(order);
      await this.phones.count(manager, order.contactPhoneE164, 'placed');
    });
  }

  private returnUrl({ locale, orderNumber }: Order): string {
    const site = this.config.get('WEB_BASE_URL').replace(/\/+$/, '');
    return `${site}/${locale}/checkout/return?order=${encodeURIComponent(orderNumber)}`;
  }

  private async succeeded(
    tx: Tx,
    order: Order,
    payment: Payment,
    result: GatewayResult,
    actor: Actor,
  ): Promise<Alert | null> {
    const { manager } = tx;
    const now = new Date();
    const alert = (reason: PaymentFailure): Alert => ({
      orderNumber: order.orderNumber,
      attemptNo: payment.attemptNo,
      reason,
    });
    if (result.amount !== payment.amount || result.currency !== payment.currency) {
      const failureCode = PaymentFailure.AMOUNT_MISMATCH;
      if (!isOpen(payment)) {
        return (await this.attempts.flag(tx, payment, failureCode)) ? alert(failureCode) : null;
      }
      await this.attempts.move(tx, payment, 'FAILED', actor, { failureCode, completedAt: now });
      await this.noteFailure(tx, order, actor);
      return alert(failureCode);
    }

    const accept = (failureCode: string | null = null) =>
      this.attempts.move(tx, payment, isOpen(payment) ? 'SUCCEEDED' : 'LATE_CONFIRMATION', actor, {
        completedAt: now,
        failureCode,
        failureMessage: null,
      });

    if (order.status === OrderStatus.PENDING_PAYMENT) {
      await accept();
      await this.attempts.closeOpen(tx, order.id, SYSTEM);
      await this.status.movePayment(tx, order, 'PAYMENT_SUCCEEDED', actor);
      await this.status.move(tx, order, 'PAYMENT_SUCCEEDED', actor);
      await manager.save(Object.assign(order, { paidTotal: payment.amount }));
      return null;
    }

    const reason = PaymentFailure.NEEDS_REFUND;
    if (await this.attempts.hasSucceeded(manager, order.id)) {
      // Paid twice, on two pages. Only one attempt of an order can be SUCCEEDED.
      return (await this.attempts.flag(tx, payment, reason)) ? alert(reason) : null;
    }
    if (order.status !== OrderStatus.CANCELLED) {
      // Cash on delivery by now; the money goes back.
      await accept(reason);
      return alert(reason);
    }

    // Cancelled. If only the window was over and the items are still there, the order lives.
    const restored =
      order.cancelReasonCode === CancelReason.PAYMENT_WINDOW_EXPIRED &&
      (await this.reserveAgain(tx, order, actor));
    await accept(restored ? null : reason);
    await this.status.movePayment(tx, order, 'LATE_PAYMENT_SUCCEEDED', actor);
    if (restored) {
      await this.status.move(tx, order, 'LATE_PAYMENT_RESTORED', actor);
      Object.assign(order, {
        requiresManualReview: true,
        cancelledAt: null,
        cancelledByType: null,
        cancelledBy: null,
        cancelReasonCode: null,
        cancelNote: null,
      });
    }
    await manager.save(Object.assign(order, { paidTotal: payment.amount }));
    return restored ? null : alert(reason);
  }

  private async failed(
    tx: Tx,
    order: Order,
    payment: Payment,
    result: GatewayResult,
    actor: Actor,
  ): Promise<null> {
    if (payment.status !== PaymentAttemptStatus.PENDING) return null;
    const event =
      result.status === 'CANCELLED'
        ? 'CANCELLED'
        : result.status === 'EXPIRED' && actor.type === ActorType.JOB
          ? 'EXPIRED'
          : 'FAILED';
    await this.attempts.move(tx, payment, event, actor, {
      completedAt: new Date(),
      failureCode: result.failureCode ?? result.status,
      failureMessage: result.failureMessage ?? null,
    });
    await this.noteFailure(tx, order, actor);
    return null;
  }

  /** The order page then offers another try. */
  private async noteFailure(tx: Tx, order: Order, actor: Actor): Promise<void> {
    if (order.status !== OrderStatus.PENDING_PAYMENT) return;
    if (order.paymentStatus !== PaymentStatus.UNPAID) return;
    await this.status.movePayment(tx, order, 'PAYMENT_FAILED', actor);
  }

  /** Takes the items out of stock once more, all or nothing. */
  private async reserveAgain(tx: Tx, order: Order, actor: Actor): Promise<boolean> {
    const { manager } = tx;
    if (order.couponCode) await this.coupons.lockByCode(manager, order.couponCode);
    const items = await manager.findBy(OrderItem, { orderId: order.id });
    const needed = new Map<string, number>();
    for (const { variantId, quantity } of items) {
      needed.set(variantId, (needed.get(variantId) ?? 0) + quantity);
    }
    const stocks = await this.inventory.lock(manager, [...needed.keys()]);
    if ([...needed].some(([id, quantity]) => (stocks.get(id) ?? 0) < quantity)) return false;
    await this.coupons.takeAgain(manager, order.id);
    await this.inventory.change(
      tx,
      [...needed].map(([variantId, quantity]) => ({ variantId, delta: -quantity })),
      {
        type: InventoryMovementType.SALE,
        actor,
        reference: { type: 'ORDER', id: order.id },
      },
    );
    return true;
  }
}

interface Alert {
  orderNumber: string;
  attemptNo: number;
  reason: PaymentFailure;
}

/** Verifying on a customer's request is still our own server asking the gateway. */
function actorOf(actor: Actor): Actor {
  return actor.type === ActorType.CUSTOMER ? SYSTEM : actor;
}

/** The gateway did not answer, or refused the call. It is logged already. */
export function isGatewayFailure(err: unknown): boolean {
  return err instanceof DomainError && err.code === ErrorCode.PAYMENT_PROVIDER_FAILED;
}

/** Still waits for its online payment, and the window is open. */
function assertPayable(order: Order): void {
  if (order.paymentStatus === PaymentStatus.PAID) {
    throw DomainError.conflict(ErrorCode.ORDER_ALREADY_PAID, 'This order is already paid');
  }
  const open =
    order.status === OrderStatus.PENDING_PAYMENT &&
    order.reservationExpiresAt !== null &&
    order.reservationExpiresAt > new Date();
  if (!open) {
    throw DomainError.conflict(
      ErrorCode.PAYMENT_WINDOW_CLOSED,
      'This order is no longer waiting for a payment',
    );
  }
}

/** The reason is in `details`. */
export function codNotAvailable(problem: string): DomainError {
  return DomainError.conflict(
    ErrorCode.COD_NOT_AVAILABLE,
    'Cash on delivery is not available for this order',
    [{ field: 'paymentMethod', message: problem }],
  );
}
