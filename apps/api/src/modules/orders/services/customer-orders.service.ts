import { Injectable } from '@nestjs/common';
import { ActorType, type CustomerCancelReason, OrderStatus } from '@storeapp/shared';
import { DomainError } from '../../../core/http/domain-error';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { type Order } from '../entities/order.entity';
import { OrderCancellationService } from './order-cancellation.service';
import { OrderPaymentsService } from './order-payments.service';
import { OrderQueryService, type OrderView } from './order-query.service';
import { OrderStatusService } from './order-status.service';

/** Who is asking: the signed-in customer, and the orders in this browser's cookie. */
export interface OrderVisitor {
  customerId: string | null;
  orderIds: readonly string[];
}

/**
 * What customers do with their own orders. Every method checks first that the order is
 * theirs; one that is not looks like one that does not exist.
 */
@Injectable()
export class CustomerOrdersService {
  constructor(
    private readonly orders: OrderQueryService,
    private readonly payments: OrderPaymentsService,
    private readonly cancellation: OrderCancellationService,
    private readonly status: OrderStatusService,
    private readonly tx: TransactionService,
  ) {}

  async get(visitor: OrderVisitor, orderNumber: string): Promise<OrderView> {
    return this.orders.view(await this.own(visitor, orderNumber));
  }

  /** The browser is back from the payment page, or still waits for the answer. */
  async checkPayment(visitor: OrderVisitor, orderNumber: string): Promise<OrderView> {
    const order = await this.own(visitor, orderNumber);
    await this.payments.check(order);
    return this.reload(order);
  }

  async retryPayment(visitor: OrderVisitor, orderNumber: string): Promise<string> {
    const order = await this.own(visitor, orderNumber);
    return this.payments.retry(order.id, actorOf(visitor));
  }

  async switchToCod(visitor: OrderVisitor, orderNumber: string): Promise<OrderView> {
    const order = await this.own(visitor, orderNumber);
    await this.payments.switchToCod(order.id, actorOf(visitor));
    return this.reload(order);
  }

  async cancel(
    visitor: OrderVisitor,
    orderNumber: string,
    reason: { reasonCode: CustomerCancelReason; note: string | null },
  ): Promise<OrderView> {
    const { id } = await this.own(visitor, orderNumber);
    const cancelled = await this.tx.run(async (tx) => {
      const order = await this.status.lock(tx.manager, id);
      // Asking twice is fine.
      if (order.status !== OrderStatus.CANCELLED) {
        await this.cancellation.cancel(tx, order, {
          event: 'CANCEL_BY_CUSTOMER',
          actor: actorOf(visitor),
          ...reason,
        });
      }
      return order;
    });
    return this.reload(cancelled);
  }

  private async reload({ id }: Order): Promise<OrderView> {
    return this.orders.view(await this.orders.get(id));
  }

  private async own(visitor: OrderVisitor, orderNumber: string): Promise<Order> {
    const order = await this.orders.findByNumber(orderNumber);
    const allowed =
      order !== null &&
      ((visitor.customerId !== null && order.customerId === visitor.customerId) ||
        visitor.orderIds.includes(order.id));
    if (!allowed) throw DomainError.notFound('Order not found');
    return order;
  }
}

/** Guests are customers without an id. */
export function actorOf({ customerId }: Pick<OrderVisitor, 'customerId'>): Actor {
  return { type: ActorType.CUSTOMER, id: customerId };
}
