import { type PaymentOperation } from '@storeapp/shared';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Order } from '../../orders/entities/order.entity';
import { Payment } from './payment.entity';

/**
 * Everything said between us and a payment gateway, redacted (CLAUDE.md rule 16).
 * Append-only: the app role cannot UPDATE or DELETE, and a trigger rejects it.
 */
@Entity('payment_transactions')
@Index('ix_payment_transactions_order', ['orderId', 'createdAt'])
@Index('ix_payment_transactions_payment', ['paymentId'])
@Index('ix_payment_transactions_event', ['provider', 'providerEventId'])
@Check(
  'ck_payment_transactions_operation',
  `"operation" IN ('INITIATE', 'VERIFY', 'WEBHOOK', 'REFUND', 'REFUND_STATUS')`,
)
@Check('ck_payment_transactions_direction', `"direction" IN ('OUTBOUND', 'INBOUND')`)
export class PaymentTransaction {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'pk_payment_transactions',
  })
  id!: string;

  @Column({ name: 'payment_id', type: 'uuid' })
  paymentId!: string;

  @ManyToOne(() => Payment, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'payment_id', foreignKeyConstraintName: 'fk_payment_transactions_payment' })
  payment?: Payment;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_payment_transactions_order' })
  order?: Order;

  @Column({ type: 'text' })
  provider!: string;

  @Column({ type: 'text' })
  operation!: PaymentOperation;

  @Column({ type: 'text' })
  direction!: 'OUTBOUND' | 'INBOUND';

  @Column({ name: 'http_status', type: 'integer', nullable: true })
  httpStatus!: number | null;

  @Column({ type: 'jsonb', nullable: true })
  request!: unknown;

  @Column({ type: 'jsonb', nullable: true })
  response!: unknown;

  /** Webhooks: the gateway's id of the event. */
  @Column({ name: 'provider_event_id', type: 'text', nullable: true })
  providerEventId!: string | null;

  @Column({ name: 'duration_ms', type: 'integer', nullable: true })
  durationMs!: number | null;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
