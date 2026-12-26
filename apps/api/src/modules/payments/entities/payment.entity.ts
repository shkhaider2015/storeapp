import { type PaymentAttemptStatus } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';
import { Order } from '../../orders/entities/order.entity';

/**
 * One attempt to pay an order online (docs/02-data-model.md §10). `status` changes only
 * through the payment attempt machine. Never deleted. What couriers collect for cash on
 * delivery gets its columns with the COD settlements.
 */
@Entity('payments')
@Index('uq_payments_order_attempt', ['orderId', 'attemptNo'], { unique: true })
@Index('uq_payments_succeeded', ['orderId'], {
  unique: true,
  where: `"status" = 'SUCCEEDED'`,
})
@Index('uq_payments_provider_payment', ['provider', 'providerPaymentId'], { unique: true })
@Index('ix_payments_open', ['initiatedAt'], { where: `"status" = 'PENDING'` })
@Check(
  'ck_payments_status',
  `"status" IN ('CREATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED')`,
)
@Check('ck_payments_amount', `"amount" > 0`)
export class Payment {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_payments' })
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_payments_order' })
  order?: Order;

  /** From 1 for each order. */
  @Column({ name: 'attempt_no', type: 'smallint' })
  attemptNo!: number;

  /** `MOCK`, `RAPID`, … */
  @Column({ type: 'text' })
  provider!: string;

  @Column({ type: 'text' })
  status!: PaymentAttemptStatus;

  /** Paisa. */
  @Column({ type: 'bigint', transformer: bigintNumber })
  amount!: number;

  @Column({ type: 'char', length: 3 })
  currency!: string;

  /** The gateway's reference, once it opened a payment page. */
  @Column({ name: 'provider_payment_id', type: 'text', nullable: true })
  providerPaymentId!: string | null;

  /** The gateway's page; works for a short time only. */
  @Column({ name: 'redirect_url', type: 'text', nullable: true })
  redirectUrl!: string | null;

  /** When the customer was sent to the gateway. */
  @Column({ name: 'initiated_at', type: 'timestamptz', nullable: true })
  initiatedAt!: Date | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  /** `PaymentFailure`, or the gateway's code. */
  @Column({ name: 'failure_code', type: 'text', nullable: true })
  failureCode!: string | null;

  @Column({ name: 'failure_message', type: 'text', nullable: true })
  failureMessage!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
