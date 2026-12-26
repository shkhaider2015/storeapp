import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ActorType,
  type AdminCancelReason,
  CourierAction,
  ErrorCode,
  findTransition,
  MessageChannel,
  MessageEvent,
  orderMachine,
  OrderAdminLimits,
  OrderNoteKind,
  OrderStatus,
  PaymentMethod,
  Permission,
  RiskRules,
  RiskSignal,
  riskScore,
} from '@storeapp/shared';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { AppConfig } from '../../../core/config/app-config.service';
import { DomainError } from '../../../core/http/domain-error';
import { versionConflict } from '../../../core/http/edit-rules';
import { REDIS } from '../../../core/redis/redis.module';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { PhoneRiskService } from '../../cod/services/phone-risk.service';
import { CouriersService } from '../../couriers/services/couriers.service';
import { FulfillmentFlowService } from '../../fulfillment/services/fulfillment-flow.service';
import { FulfillmentIssuesService } from '../../fulfillment/services/fulfillment-issues.service';
import { MessagingService } from '../../messaging/services/messaging.service';
import { BookingChangesService } from '../../shipments/services/booking-changes.service';
import { OrderNote } from '../entities/order-note.entity';
import { Order } from '../entities/order.entity';
import { OrderConfirmedEvent } from '../events/order.events';
import { OrderCancellationService } from './order-cancellation.service';
import { OrderStatusService } from './order-status.service';

export interface ConfirmOrderInput {
  courierId: string;
  note: string | null;
  version: number;
}

export interface CancelOrderInput {
  reasonCode: AdminCancelReason;
  note: string | null;
  /** Also when the courier refuses to cancel the booking. */
  force?: boolean;
  version: number;
}

export interface HoldInput {
  note: string | null;
  version: number;
}

export interface NoteInput {
  kind: OrderNoteKind;
  body: string | null;
}

export const staffActor = (staff: Pick<AuthenticatedStaff, 'id'>): Actor => ({
  type: ActorType.STAFF,
  id: staff.id,
});

/**
 * What ADMIN does to an order besides editing it (docs/11-workflows.md §4): confirm it with a
 * courier, cancel it, hold and release it, write notes and log calls, send the link again.
 * Every change locks the order first and checks the version the screen showed.
 */
@Injectable()
export class AdminOrderActionsService {
  constructor(
    private readonly tx: TransactionService,
    private readonly status: OrderStatusService,
    private readonly cancellation: OrderCancellationService,
    private readonly flow: FulfillmentFlowService,
    private readonly issues: FulfillmentIssuesService,
    private readonly bookings: BookingChangesService,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly couriers: CouriersService,
    private readonly phones: PhoneRiskService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly messaging: MessagingService,
    private readonly config: AppConfig,
  ) {}

  /**
   * Guards of `→ CONFIRMED` (docs/03-state-machines.md): a courier that delivers there; for
   * cash on delivery a phone that is not blocked; for a flagged order the permission and a note.
   */
  async confirm(id: string, input: ConfirmOrderInput, staff: AuthenticatedStaff): Promise<void> {
    await this.tx.run(async (tx) => {
      const { manager } = tx;
      const order = await this.locked(manager, id, input.version, 'CONFIRM');
      if (order.requiresManualReview) {
        if (!staff.permissions.includes(Permission.ORDERS_CONFIRM_FLAGGED)) {
          throw new DomainError(
            ErrorCode.FORBIDDEN,
            'Confirming an order that needs a review takes another permission',
            HttpStatus.FORBIDDEN,
          );
        }
        if (!input.note) {
          throw DomainError.invalidField('note', 'isNotEmpty', 'Say why it may go out');
        }
      }
      const cod = order.paymentMethod === PaymentMethod.COD;
      if (cod && (await this.phones.isBlocked(order.contactPhoneE164, manager))) {
        throw DomainError.conflict(
          ErrorCode.COD_NOT_AVAILABLE,
          'This phone number may not pay cash on delivery',
        );
      }
      const courier = await this.couriers.assertServiceable(
        input.courierId,
        order.shipCityId,
        cod,
        manager,
      );
      await this.status.move(tx, order, 'CONFIRM', staffActor(staff), {
        ...(input.note && { note: input.note }),
        metadata: { courier: courier.code },
      });
      // save(), not update(): the audit log only sees entity-manager saves.
      await manager.save(
        Object.assign(order, {
          selectedCourierId: courier.id,
          confirmedAt: new Date(),
          confirmedBy: staff.id,
        }),
      );
      await this.flow.startPicking(tx, order, staffActor(staff));
      tx.publishAfterCommit(new OrderConfirmedEvent(order.id, courier.id));
    });
  }

  /**
   * Before the handover only; a booked courier is asked first. Stock, coupon and payments
   * follow; a paid order stays PAID until its refund (Phase 16).
   */
  async cancel(id: string, input: CancelOrderInput, staff: AuthenticatedStaff): Promise<void> {
    const actor = staffActor(staff);
    const { manager } = this.dataSource;
    const seen = await manager.findOneBy(Order, { id });
    if (!seen) throw DomainError.notFound('Order not found');
    assertCurrent(seen, input.version, 'CANCEL');
    const shipment = await this.bookings.live(manager, id);
    const request = { action: CourierAction.CANCEL, force: input.force };
    await this.bookings.withCourier(seen, shipment, request, actor, (booking) =>
      this.tx.run(async (tx) => {
        const order = await this.locked(tx.manager, id, input.version, 'CANCEL');
        await this.cancellation.cancel(tx, order, {
          event: 'CANCEL',
          actor,
          reasonCode: input.reasonCode,
          note: input.note,
          booking,
        });
      }),
    );
  }

  /** Stops the order where it is, and whoever works on it. A courier booking stays. */
  async hold(id: string, input: HoldInput, staff: AuthenticatedStaff): Promise<void> {
    await this.tx.run(async (tx) => {
      const order = await this.locked(tx.manager, id, input.version, 'HOLD');
      await this.flow.hold(tx, order, staffActor(staff), 'HOLD', {
        ...(input.note && { note: input.note }),
      });
    });
  }

  /** Goes on where it was held, with the same person when they still can. */
  async release(id: string, input: HoldInput, staff: AuthenticatedStaff): Promise<void> {
    await this.tx.run(async (tx) => {
      const order = await this.locked(tx.manager, id, input.version, 'RESUME');
      await this.issues.assertNone(tx.manager, order.id);
      await this.flow.resume(tx, order, staffActor(staff), 'RESUME', {
        ...(input.note && { note: input.note }),
      });
    });
  }

  /**
   * A note, or a confirmation call. A call nobody answered is a risk signal on this order
   * and is counted for the phone (docs/11-workflows.md §3).
   */
  async addNote(id: string, input: NoteInput, staff: AuthenticatedStaff): Promise<OrderNote> {
    if (input.kind === OrderNoteKind.NOTE && !input.body) {
      throw DomainError.invalidField('body', 'isNotEmpty', 'Write the note');
    }
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      const order = await this.status.lock(manager, id);
      const note = await manager.save(
        manager.create(OrderNote, {
          orderId: order.id,
          kind: input.kind,
          body: input.body,
          createdBy: staff.id,
        }),
      );
      if (input.kind === OrderNoteKind.CALL_UNREACHABLE) {
        await this.phones.count(manager, order.contactPhoneE164, 'unreachable');
        if (!order.riskSignals.includes(RiskSignal.UNREACHABLE)) {
          const riskSignals = [...order.riskSignals, RiskSignal.UNREACHABLE];
          const score = riskScore(riskSignals);
          await manager.save(
            Object.assign(order, {
              riskSignals,
              riskScore: score,
              // Never lifted here: only a person who looked at the order does that, by confirming.
              requiresManualReview:
                order.requiresManualReview ||
                (order.paymentMethod === PaymentMethod.COD && score >= RiskRules.REVIEW_SCORE),
            }),
          );
        }
      }
      return manager.findOneOrFail(OrderNote, {
        where: { id: note.id },
        relations: { author: true },
      });
    });
  }

  /**
   * The tracking link by SMS, at most once a minute per order. Its own limit, not the
   * customer's code budget (ContactLimiter): only staff can ask for it.
   */
  async resendTracking(order: Order): Promise<void> {
    if (order.status === OrderStatus.PENDING_PAYMENT) {
      throw DomainError.conflict(
        ErrorCode.INVALID_STATUS_TRANSITION,
        'The customer is still paying for this order',
      );
    }
    const seconds = OrderAdminLimits.RESEND_TRACKING_SECONDS;
    const first = await this.redis.set(`track:resend:${order.id}`, '1', 'EX', seconds, 'NX');
    if (!first) {
      const wait = Math.max(1, await this.redis.ttl(`track:resend:${order.id}`));
      throw new DomainError(
        ErrorCode.RATE_LIMITED,
        `Wait ${wait} seconds before sending it again`,
        HttpStatus.TOO_MANY_REQUESTS,
        [{ field: 'retryAfterSeconds', message: String(wait) }],
      );
    }
    await this.messaging.send({
      event: MessageEvent.ORDER_TRACKING_LINK,
      channel: MessageChannel.SMS,
      to: order.contactPhoneE164,
      locale: order.locale,
      customerId: order.customerId,
      orderId: order.id,
      values: {
        name: order.contactName,
        orderNumber: order.orderNumber,
        link: trackingLink(this.config.get('WEB_BASE_URL'), order),
      },
    });
  }

  /** Locks the order, checks the version and that the event applies to its status. */
  private async locked(
    manager: Parameters<OrderStatusService['lock']>[0],
    id: string,
    version: number,
    event: string,
  ): Promise<Order> {
    const order = await this.status.lock(manager, id);
    assertCurrent(order, version, event);
    return order;
  }
}

function assertCurrent(order: Order, version: number, event: string): void {
  if (order.version !== version) throw versionConflict();
  if (!findTransition(orderMachine, order.status, event)) {
    throw DomainError.conflict(
      ErrorCode.INVALID_STATUS_TRANSITION,
      `Cannot apply ${event} to an order in status ${order.status}`,
    );
  }
}

export function trackingLink(webBaseUrl: string, order: Pick<Order, 'locale' | 'trackingToken'>) {
  return `${webBaseUrl.replace(/\/+$/, '')}/${order.locale}/track/${order.trackingToken}`;
}
