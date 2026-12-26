import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const WebhookEventStatus = {
  RECEIVED: 'RECEIVED',
  PROCESSED: 'PROCESSED',
  IGNORED: 'IGNORED',
  FAILED: 'FAILED',
} as const;
export type WebhookEventStatus = (typeof WebhookEventStatus)[keyof typeof WebhookEventStatus];

/**
 * Events received from providers (docs/02-data-model.md §11). The unique key makes every
 * webhook idempotent: an event is inserted before anything is done about it. The payload
 * itself is not kept, only its hash.
 */
@Entity('webhook_events')
@Index('uq_webhook_events_source_event', ['source', 'eventId'], { unique: true })
@Index('ix_webhook_events_received_at', ['receivedAt'])
@Check('ck_webhook_events_status', `"status" IN ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED')`)
export class WebhookEvent {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'pk_webhook_events',
  })
  id!: string;

  /** `TWILIO`; later `PAYMENT:RAPID`, `COURIER:POSTEX`, … */
  @Column({ type: 'text' })
  source!: string;

  /** The provider's id of the event, or one built from what identifies it. */
  @Column({ name: 'event_id', type: 'text' })
  eventId!: string;

  @Column({ type: 'text' })
  status!: WebhookEventStatus;

  /** Hex SHA-256. */
  @Column({ name: 'payload_hash', type: 'text' })
  payloadHash!: string;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @CreateDateColumn({ name: 'received_at', type: 'timestamptz' })
  receivedAt!: Date;

  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true })
  processedAt!: Date | null;
}
