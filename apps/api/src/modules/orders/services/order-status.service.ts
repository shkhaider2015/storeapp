import { Injectable } from '@nestjs/common';
import {
  orderMachine,
  type OrderStatus,
  paymentMachine,
  type PaymentStatus,
  StatusEntityType,
} from '@storeapp/shared';
import type { EntityManager } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { type Actor, StateMachineService } from '../../../core/state-machine/state-machine.service';
import { StatusHistory } from '../../../core/state-machine/status-history.entity';
import { type Tx } from '../../../core/state-machine/transaction.service';
import { Order } from '../entities/order.entity';

export interface StatusReason {
  reasonCode?: string;
  note?: string;
  metadata?: Record<string, unknown>;
}

/** The two status columns of an order, and the lock that everything else starts with. */
@Injectable()
export class OrderStatusService {
  constructor(private readonly stateMachine: StateMachineService) {}

  /** Every change of an order locks it first, then its payments, coupon, variants, products. */
  async lock(manager: EntityManager, id: string): Promise<Order> {
    const order = await manager.findOne(Order, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!order) throw DomainError.notFound('Order not found');
    return order;
  }

  /** The first rows of the timeline. */
  async recordPlaced({ manager }: Tx, order: Order, actor: Actor): Promise<void> {
    const first = { fromStatus: null, event: 'PLACE', entityType: StatusEntityType.ORDER };
    const who = { actorType: actor.type, actorId: actor.id ?? null };
    const ids = { entityId: order.id, orderId: order.id };
    await manager.save([
      manager.create(StatusHistory, {
        ...first,
        ...who,
        ...ids,
        field: 'status',
        toStatus: order.status,
      }),
      manager.create(StatusHistory, {
        ...first,
        ...who,
        ...ids,
        field: 'payment_status',
        toStatus: order.paymentStatus,
      }),
    ]);
  }

  async move(tx: Tx, order: Order, event: string, actor: Actor, why?: StatusReason): Promise<void> {
    const { to } = await this.stateMachine.transition<OrderStatus>(tx, {
      machine: orderMachine,
      entityType: StatusEntityType.ORDER,
      target: { table: 'orders', id: order.id },
      from: order.status,
      event,
      actor,
      orderId: order.id,
      ...why,
    });
    order.status = to;
    order.version += 1;
  }

  async movePayment(
    tx: Tx,
    order: Order,
    event: string,
    actor: Actor,
    why?: StatusReason,
  ): Promise<void> {
    const { to } = await this.stateMachine.transition<PaymentStatus>(tx, {
      machine: paymentMachine,
      entityType: StatusEntityType.ORDER,
      target: { table: 'orders', id: order.id, statusColumn: 'payment_status' },
      from: order.paymentStatus,
      event,
      actor,
      orderId: order.id,
      ...why,
    });
    order.paymentStatus = to;
    order.version += 1;
  }
}
