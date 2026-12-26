import {
  type Locale,
  type MessageChannel,
  type MessageEvent,
  type MessageStatus,
  type StaffMessageEvent,
} from '@storeapp/shared';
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
import { uuidv7 } from '../../../core/database/uuid';
import { Customer } from '../../customers/entities/customer.entity';
import { Order } from '../../orders/entities/order.entity';

/**
 * Every SMS, WhatsApp message and email we send (docs/02-data-model.md §15). `status`
 * changes only through the message state machine. Codes and links are never stored:
 * `body_preview` has them redacted.
 */
@Entity('message_logs')
@Index('ix_message_logs_provider_message', ['provider', 'providerMessageId'])
@Index('ix_message_logs_order', ['orderId'])
@Index('ix_message_logs_recipient', ['recipient', 'createdAt'])
@Index('ix_message_logs_customer', ['customerId'])
// One fallback per message, however often a job or a delivery report repeats.
@Index('uq_message_logs_fallback', ['fallbackOfId'], { unique: true })
@Check('ck_message_logs_channel', `"channel" IN ('SMS', 'WHATSAPP', 'EMAIL')`)
@Check(
  'ck_message_logs_status',
  `"status" IN ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'UNDELIVERED')`,
)
@Check('ck_message_logs_locale', `"locale" IN ('en', 'ur')`)
@Check(
  'ck_message_logs_event',
  `"template_event" IN ('OTP', 'EMAIL_VERIFY', 'PASSWORD_RESET', 'ACCOUNT_EXISTS', 'ORDER_CONFIRMATION', 'ORDER_CANCELLED', 'STAFF_INVITE', 'STAFF_PASSWORD_RESET')`,
)
export class MessageLog {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_message_logs' })
  id!: string;

  @Column({ type: 'text' })
  channel!: MessageChannel;

  /** E.164 number or email address. */
  @Column({ type: 'text' })
  recipient!: string;

  @Column({ name: 'template_event', type: 'text' })
  templateEvent!: MessageEvent | StaffMessageEvent;

  @Column({ type: 'text' })
  locale!: Locale;

  /** Set when it is sent. */
  @Column({ type: 'text', nullable: true })
  provider!: string | null;

  @Column({ name: 'provider_message_id', type: 'text', nullable: true })
  providerMessageId!: string | null;

  @Column({ type: 'text', default: 'QUEUED' })
  status!: MessageStatus;

  /** The provider's code, or ours (`MessageErrorCode`). */
  @Column({ name: 'error_code', type: 'text', nullable: true })
  errorCode!: string | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage!: string | null;

  @Column({ type: 'integer', default: 0 })
  attempts!: number;

  /** On a WhatsApp message: the SMS that did not arrive. */
  @Column({ name: 'fallback_of_id', type: 'uuid', nullable: true })
  fallbackOfId!: string | null;

  @ManyToOne(() => MessageLog, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'fallback_of_id',
    foreignKeyConstraintName: 'fk_message_logs_fallback_of',
  })
  fallbackOf?: MessageLog | null;

  @Column({ name: 'order_id', type: 'uuid', nullable: true })
  orderId!: string | null;

  @ManyToOne(() => Order, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_message_logs_order' })
  order?: Order | null;

  @Column({ name: 'customer_id', type: 'uuid', nullable: true })
  customerId!: string | null;

  @ManyToOne(() => Customer, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'customer_id', foreignKeyConstraintName: 'fk_message_logs_customer' })
  customer?: Customer | null;

  @Column({ name: 'body_preview', type: 'text', nullable: true })
  bodyPreview!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
