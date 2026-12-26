import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ActorType,
  CancelReason,
  OrderStatus,
  PaymentMethod,
  PaymentRules,
} from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { SettingsService } from '../../settings/settings.service';
import { Order } from '../entities/order.entity';
import { OrderCancellationService } from './order-cancellation.service';
import { isGatewayFailure, OrderPaymentsService } from './order-payments.service';
import { OrderStatusService } from './order-status.service';

const JOB: Actor = { type: ActorType.JOB };
const BATCH = 200;

/** Cancels orders that waited too long, and gives their stock back. Run by jobs only. */
@Injectable()
export class OrderExpiryService {
  private readonly logger = new Logger(OrderExpiryService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly status: OrderStatusService,
    private readonly payments: OrderPaymentsService,
    private readonly cancellation: OrderCancellationService,
    private readonly settings: SettingsService,
  ) {}

  /**
   * The end of an online payment window. The gateway is asked first, so an order paid in the
   * last second is not cancelled. Returns whether the order was cancelled; false also when it
   * must be tried again later (the sweeper does).
   */
  async expire(orderId: string): Promise<boolean> {
    const found = await this.dataSource.manager.findOneBy(Order, { id: orderId });
    if (!found || !isOver(found)) return false;
    try {
      await this.payments.verifyOpen(orderId, JOB);
    } catch (err) {
      if (!isGatewayFailure(err)) throw err;
      const waited = Date.now() - found.reservationExpiresAt!.getTime();
      if (waited < PaymentRules.UNREACHABLE_GRACE_MINUTES * 60_000) return false;
      // The items cannot wait for ever. A payment found later restores the order.
      this.logger.warn({ orderId }, 'Order expires without an answer from the gateway');
    }
    return this.tx.run(async (tx) => {
      const order = await this.status.lock(tx.manager, orderId);
      if (!isOver(order)) return false;
      await this.cancellation.cancel(tx, order, {
        event: 'PAYMENT_WINDOW_EXPIRED',
        actor: JOB,
        reasonCode: CancelReason.PAYMENT_WINDOW_EXPIRED,
      });
      return true;
    });
  }

  /** Orders whose own job got lost. Returns how many were cancelled. */
  async sweep(): Promise<number> {
    const rows = (await this.dataSource.query(
      `SELECT id FROM orders WHERE status = 'PENDING_PAYMENT' AND reservation_expires_at < now()
        ORDER BY reservation_expires_at LIMIT $1`,
      [BATCH],
    )) as { id: string }[];
    return this.each(rows, (id) => this.expire(id));
  }

  /** Cash on delivery that nobody confirmed within `cod_auto_cancel_hours`. */
  async cancelUnconfirmed(): Promise<number> {
    const { codAutoCancelHours } = await this.settings.get();
    const rows = (await this.dataSource.query(
      `SELECT id FROM orders
        WHERE status = 'PENDING_CONFIRMATION' AND payment_method = 'COD'
          AND created_at < now() - make_interval(hours => $1)
        ORDER BY created_at LIMIT $2`,
      [codAutoCancelHours, BATCH],
    )) as { id: string }[];
    return this.each(rows, (id) =>
      this.tx.run(async (tx) => {
        const order = await this.status.lock(tx.manager, id);
        if (
          order.status !== OrderStatus.PENDING_CONFIRMATION ||
          order.paymentMethod !== PaymentMethod.COD
        ) {
          return false;
        }
        await this.cancellation.cancel(tx, order, {
          event: 'COD_CONFIRMATION_TIMEOUT',
          actor: JOB,
          reasonCode: CancelReason.COD_NOT_CONFIRMED,
        });
        return true;
      }),
    );
  }

  /** One order that fails does not hold up the others. */
  private async each(
    rows: { id: string }[],
    work: (id: string) => Promise<boolean>,
  ): Promise<number> {
    let cancelled = 0;
    const errors: unknown[] = [];
    for (const { id } of rows) {
      try {
        if (await work(id)) cancelled += 1;
      } catch (err) {
        this.logger.error({ err, orderId: id }, 'Could not cancel an order');
        errors.push(err);
      }
    }
    if (errors.length) throw new AggregateError(errors, `${errors.length} orders not cancelled`);
    return cancelled;
  }
}

function isOver(order: Order): boolean {
  return (
    order.status === OrderStatus.PENDING_PAYMENT &&
    order.reservationExpiresAt !== null &&
    order.reservationExpiresAt <= new Date()
  );
}
