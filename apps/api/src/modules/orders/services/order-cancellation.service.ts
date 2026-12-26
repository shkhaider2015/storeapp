import { Injectable } from '@nestjs/common';
import { type CancelReason, InventoryMovementType, PaymentStatus } from '@storeapp/shared';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { type Tx } from '../../../core/state-machine/transaction.service';
import { PhoneRiskService } from '../../cod/services/phone-risk.service';
import { CouponsService } from '../../coupons/services/coupons.service';
import { InventoryService } from '../../inventory/services/inventory.service';
import { PaymentAttemptsService } from '../../payments/services/payment-attempts.service';
import { OrderItem } from '../entities/order-item.entity';
import { Order } from '../entities/order.entity';
import { OrderStatusService } from './order-status.service';

/** The order machine's events that end in CANCELLED. */
export type CancelEvent =
  'CANCEL' | 'CANCEL_BY_CUSTOMER' | 'PAYMENT_WINDOW_EXPIRED' | 'COD_CONFIRMATION_TIMEOUT';

export interface Cancellation {
  event: CancelEvent;
  actor: Actor;
  reasonCode: CancelReason;
  note?: string | null;
}

/**
 * Cancels an order that has not left the warehouse: the stock comes back, the coupon can be
 * used again, open payments are closed (docs/03-state-machines.md, "Side effects"). An order
 * already paid stays PAID: its money goes back with the refunds.
 */
@Injectable()
export class OrderCancellationService {
  constructor(
    private readonly status: OrderStatusService,
    private readonly attempts: PaymentAttemptsService,
    private readonly coupons: CouponsService,
    private readonly inventory: InventoryService,
    private readonly risk: PhoneRiskService,
  ) {}

  /** The caller has locked the order. */
  async cancel(tx: Tx, order: Order, cancellation: Cancellation): Promise<void> {
    const { event, actor, reasonCode, note } = cancellation;
    const { manager } = tx;
    const why = { reasonCode, ...(note && { note }) };
    await this.status.move(tx, order, event, actor, why);

    const expired = event === 'PAYMENT_WINDOW_EXPIRED';
    await this.attempts.closeOpen(tx, order.id, actor, expired ? 'EXPIRED' : 'CANCELLED');
    const wasCod = order.paymentStatus === PaymentStatus.COD_PENDING;
    if (wasCod) {
      await this.status.movePayment(tx, order, 'VOID', actor, why);
    } else if (order.paymentStatus !== PaymentStatus.PAID) {
      const next = expired ? 'PAYMENT_EXPIRED' : 'ORDER_CANCELLED';
      await this.status.movePayment(tx, order, next, actor, why);
    }
    // save(), not update(): the audit log only sees entity-manager saves.
    await manager.save(
      Object.assign(order, {
        cancelledAt: new Date(),
        cancelledByType: actor.type,
        cancelledBy: actor.id ?? null,
        cancelReasonCode: reasonCode,
        cancelNote: note ?? null,
      }),
    );

    await this.coupons.giveBack(manager, order.id);
    const items = await manager.findBy(OrderItem, { orderId: order.id });
    await this.inventory.change(
      tx,
      items.map(({ variantId, quantity }) => ({ variantId, delta: quantity })),
      {
        type: InventoryMovementType.CANCELLATION_RELEASE,
        actor,
        reference: { type: 'ORDER', id: order.id },
      },
    );
    if (wasCod) await this.risk.count(manager, order.contactPhoneE164, 'cancelled');
  }
}
