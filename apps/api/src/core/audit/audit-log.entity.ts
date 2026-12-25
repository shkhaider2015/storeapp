import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

/**
 * One audited action or entity change (docs/02-data-model.md §16).
 *
 * The table is partitioned by month on created_at and append-only (the app role has
 * INSERT/SELECT only, a trigger rejects UPDATE/DELETE/TRUNCATE). TypeORM cannot express
 * partitioning, so its schema lives in a hand-written migration and the entity is
 * excluded from schema sync and drift checks (synchronize: false).
 * Write through AuditService, never directly.
 */
@Entity({ name: 'audit_logs', synchronize: false })
export class AuditLog {
  @PrimaryGeneratedColumn('identity', { type: 'bigint', generatedIdentity: 'ALWAYS' })
  id!: string;

  /** Part of the primary key because the table is partitioned on it. */
  @PrimaryColumn({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'actor_type', type: 'text' })
  actorType!: string;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId!: string | null;

  @Column({ name: 'actor_roles', type: 'text', array: true, default: () => `'{}'` })
  actorRoles!: string[];

  /** `<entity>.<verb>` for entity changes, or a named action such as `auth.login`. */
  @Column({ type: 'text' })
  action!: string;

  @Column({ name: 'entity_type', type: 'text', nullable: true })
  entityType!: string | null;

  /** Text, because ids are uuids for most entities and 1 for store_settings. */
  @Column({ name: 'entity_id', type: 'text', nullable: true })
  entityId!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  before!: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  after!: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  diff!: Record<string, unknown> | null;

  @Column({ type: 'inet', nullable: true })
  ip!: string | null;

  @Column({ name: 'user_agent', type: 'text', nullable: true })
  userAgent!: string | null;

  @Column({ name: 'request_id', type: 'text', nullable: true })
  requestId!: string | null;

  @Column({ type: 'jsonb', default: () => `'{}'` })
  metadata!: Record<string, unknown>;
}
