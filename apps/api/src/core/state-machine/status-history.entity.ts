import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * One row per status change of any state machine (docs/02-data-model.md).
 * Append-only: the app role cannot UPDATE or DELETE, and a trigger rejects it.
 */
@Entity('status_history')
@Index('ix_status_history_order', ['orderId', 'createdAt'])
@Index('ix_status_history_entity', ['entityType', 'entityId', 'createdAt'])
@Check(
  'ck_status_history_entity_type',
  `"entity_type" IN ('ORDER', 'PAYMENT', 'SHIPMENT', 'RETURN', 'FULFILLMENT_TASK', 'REFUND', 'STAFF_USER', 'CATEGORY', 'IMAGE', 'PRODUCT', 'PRODUCT_VARIANT', 'MESSAGE')`,
)
@Check('ck_status_history_field', `"field" IN ('status', 'payment_status')`)
@Check(
  'ck_status_history_actor_type',
  `"actor_type" IN ('STAFF', 'CUSTOMER', 'SYSTEM', 'WEBHOOK', 'JOB')`,
)
export class StatusHistory {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'pk_status_history',
  })
  id!: string;

  @Column({ name: 'entity_type', type: 'text' })
  entityType!: string;

  @Column({ name: 'entity_id', type: 'uuid' })
  entityId!: string;

  /** Denormalized for the order timeline. */
  @Column({ name: 'order_id', type: 'uuid', nullable: true })
  orderId!: string | null;

  @Column({ type: 'text' })
  field!: string;

  /** Null when the record is created in its initial status. */
  @Column({ name: 'from_status', type: 'text', nullable: true })
  fromStatus!: string | null;

  @Column({ name: 'to_status', type: 'text' })
  toStatus!: string;

  @Column({ type: 'text' })
  event!: string;

  @Column({ name: 'actor_type', type: 'text' })
  actorType!: string;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId!: string | null;

  @Column({ name: 'reason_code', type: 'text', nullable: true })
  reasonCode!: string | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  // Written without ::jsonb because that is how TypeORM reads the default back.
  @Column({ type: 'jsonb', default: () => `'{}'` })
  metadata!: Record<string, unknown>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
