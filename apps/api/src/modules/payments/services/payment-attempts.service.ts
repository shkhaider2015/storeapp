import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ActorType,
  paymentAttemptMachine,
  PaymentAttemptStatus,
  StatusEntityType,
} from '@storeapp/shared';
import { DataSource, type EntityManager, In } from 'typeorm';
import { type Actor, StateMachineService } from '../../../core/state-machine/state-machine.service';
import { type Tx } from '../../../core/state-machine/transaction.service';
import { StatusHistory } from '../../../core/state-machine/status-history.entity';
import { Payment } from '../entities/payment.entity';

export const OPEN_ATTEMPT = [PaymentAttemptStatus.CREATED, PaymentAttemptStatus.PENDING] as const;

/** Online payment attempts and their status. The order must be locked by the caller. */
@Injectable()
export class PaymentAttemptsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly stateMachine: StateMachineService,
  ) {}

  find(id: string): Promise<Payment | null> {
    return this.dataSource.manager.findOneBy(Payment, { id });
  }

  findByProviderId(provider: string, providerPaymentId: string): Promise<Payment | null> {
    return this.dataSource.manager.findOneBy(Payment, { provider, providerPaymentId });
  }

  /** Attempts the customer may still be paying; the newest first. */
  findOpen(orderId: string): Promise<Payment[]> {
    return this.dataSource.manager.find(Payment, {
      where: { orderId, status: In(OPEN_ATTEMPT) },
      order: { attemptNo: 'DESC' },
    });
  }

  latest(orderId: string, manager = this.dataSource.manager): Promise<Payment | null> {
    return manager.findOne(Payment, { where: { orderId }, order: { attemptNo: 'DESC' } });
  }

  hasSucceeded(manager: EntityManager, orderId: string): Promise<boolean> {
    return manager.existsBy(Payment, { orderId, status: PaymentAttemptStatus.SUCCEEDED });
  }

  /** Ids of attempts waiting for the customer since before `before`. */
  async findStale(before: Date, limit: number): Promise<string[]> {
    const rows = (await this.dataSource.query(
      `SELECT id FROM payments WHERE status = 'PENDING' AND initiated_at < $1
        ORDER BY initiated_at LIMIT $2`,
      [before, limit],
    )) as { id: string }[];
    return rows.map((row) => row.id);
  }

  async create(
    { manager }: Tx,
    order: { id: string; total: number; currency: string },
    provider: string,
    actor: Actor,
  ): Promise<Payment> {
    const previous = await this.latest(order.id, manager);
    const payment = await manager.save(
      manager.create(Payment, {
        orderId: order.id,
        attemptNo: (previous?.attemptNo ?? 0) + 1,
        provider,
        status: PaymentAttemptStatus.CREATED,
        amount: order.total,
        currency: order.currency,
      }),
    );
    await manager.save(
      manager.create(StatusHistory, {
        entityType: StatusEntityType.PAYMENT,
        entityId: payment.id,
        orderId: order.id,
        field: 'status',
        fromStatus: null,
        toStatus: payment.status,
        event: 'CREATE',
        actorType: actor.type,
        actorId: actor.id ?? null,
      }),
    );
    return payment;
  }

  async lock(manager: EntityManager, id: string): Promise<Payment> {
    return manager.findOneOrFail(Payment, { where: { id }, lock: { mode: 'pessimistic_write' } });
  }

  /** Changes the status, and with it what else is known now. */
  async move(
    tx: Tx,
    payment: Payment,
    event: string,
    actor: Actor,
    values: Partial<
      Pick<
        Payment,
        | 'providerPaymentId'
        | 'redirectUrl'
        | 'initiatedAt'
        | 'completedAt'
        | 'failureCode'
        | 'failureMessage'
      >
    > = {},
  ): Promise<void> {
    const { to } = await this.stateMachine.transition(tx, {
      machine: paymentAttemptMachine,
      entityType: StatusEntityType.PAYMENT,
      target: { table: 'payments', id: payment.id, versionColumn: null },
      from: payment.status,
      event,
      actor,
      orderId: payment.orderId,
      ...(values.failureCode && { reasonCode: values.failureCode }),
    });
    await tx.manager.update(Payment, { id: payment.id }, values);
    Object.assign(payment, values, { status: to });
  }

  /** Nobody is waiting for these any more: a new attempt, cash on delivery, or no order. */
  async closeOpen(
    tx: Tx,
    orderId: string,
    actor: Actor,
    event: 'CANCELLED' | 'EXPIRED' = 'CANCELLED',
  ): Promise<void> {
    const open = await tx.manager.find(Payment, {
      where: { orderId, status: In(OPEN_ATTEMPT) },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    for (const payment of open) {
      const by = event === 'EXPIRED' ? { type: ActorType.JOB } : actor;
      await this.move(tx, payment, event, by, { completedAt: new Date() });
    }
  }

  /** For staff to sort out; the status stays as it is. False when it was noted before. */
  async flag({ manager }: Tx, payment: Payment, failureCode: string): Promise<boolean> {
    if (payment.failureCode === failureCode) return false;
    await manager.update(Payment, { id: payment.id }, { failureCode });
    payment.failureCode = failureCode;
    return true;
  }
}
