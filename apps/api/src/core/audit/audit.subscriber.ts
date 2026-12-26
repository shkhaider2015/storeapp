import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  DataSource,
  type EntityMetadata,
  type EntitySubscriberInterface,
  type InsertEvent,
  type ObjectLiteral,
  type RemoveEvent,
  type SoftRemoveEvent,
  type UpdateEvent,
} from 'typeorm';
import { AuditService } from './audit.service';
import { type AuditedOptions, auditedOptions } from './audited.decorator';

type Snapshot = Record<string, unknown>;

/**
 * Records inserts, updates and deletes of @Audited entities in audit_logs, in the same
 * transaction as the change, so an entry exists exactly when the change commits.
 */
@Injectable()
export class AuditSubscriber implements EntitySubscriberInterface {
  constructor(
    @InjectDataSource() dataSource: DataSource,
    private readonly audit: AuditService,
  ) {
    dataSource.subscribers.push(this);
  }

  async afterInsert(event: InsertEvent<ObjectLiteral>): Promise<void> {
    const options = auditedOptions(event.metadata.target);
    if (!options) return;
    await this.audit.record(
      {
        action: `${options.entityType}.create`,
        entityType: options.entityType,
        entityId: entityId(event.metadata, event.entity),
        before: null,
        after: masked(options, snapshot(event.metadata, options, event.entity)),
      },
      event.manager,
    );
  }

  async afterUpdate(event: UpdateEvent<ObjectLiteral>): Promise<void> {
    const options = auditedOptions(event.metadata.target);
    if (!options || !event.entity) return;
    const before = event.databaseEntity
      ? snapshot(event.metadata, options, event.databaseEntity)
      : null;
    // A partial entity passed to save() leaves the other properties as they were.
    const after = { ...before, ...snapshot(event.metadata, options, event.entity, true) };
    if (before && !hasChanges(before, after)) return;
    await this.audit.record(
      {
        action: `${options.entityType}.update`,
        entityType: options.entityType,
        entityId: entityId(event.metadata, event.databaseEntity ?? event.entity),
        before: before && masked(options, before),
        after: masked(options, after),
        // Two values can look the same once masked.
        metadata: options.mask && before ? { changed: changedKeys(before, after) } : undefined,
      },
      event.manager,
    );
  }

  async afterSoftRemove(event: SoftRemoveEvent<ObjectLiteral>): Promise<void> {
    const options = auditedOptions(event.metadata.target);
    if (!options) return;
    const row = event.databaseEntity ?? event.entity;
    await this.audit.record(
      {
        action: `${options.entityType}.soft_delete`,
        entityType: options.entityType,
        entityId: row ? entityId(event.metadata, row) : String(event.entityId),
        before: row ? masked(options, snapshot(event.metadata, options, row)) : null,
        after: null,
      },
      event.manager,
    );
  }

  /** Before, not after: TypeORM clears the id on the entity once it is removed. */
  async beforeRemove(event: RemoveEvent<ObjectLiteral>): Promise<void> {
    const options = auditedOptions(event.metadata.target);
    if (!options) return;
    const row = event.databaseEntity ?? event.entity;
    await this.audit.record(
      {
        action: `${options.entityType}.delete`,
        entityType: options.entityType,
        entityId: row ? entityId(event.metadata, row) : String(event.entityId),
        before: row ? masked(options, snapshot(event.metadata, options, row)) : null,
        after: null,
      },
      event.manager,
    );
  }
}

function entityId(metadata: EntityMetadata, entity: ObjectLiteral): string {
  return metadata.primaryColumns.map((c) => String(c.getEntityValue(entity))).join(':');
}

/** Column values by property name, minus version, timestamps and excluded properties. */
function snapshot(
  metadata: EntityMetadata,
  options: AuditedOptions,
  entity: ObjectLiteral,
  skipUndefined = false,
): Snapshot {
  const out: Snapshot = {};
  for (const column of metadata.columns) {
    if (column.isVersion || column.isCreateDate || column.isUpdateDate || column.isDeleteDate)
      continue;
    if (options.exclude?.includes(column.propertyName)) continue;
    const value: unknown = column.getEntityValue(entity);
    if (value === undefined && skipUndefined) continue;
    out[column.propertyName] = value;
  }
  return out;
}

const json = (v: unknown) => JSON.stringify(v instanceof Date ? v.toISOString() : (v ?? null));

function changedKeys(before: Snapshot, after: Snapshot): string[] {
  return Object.keys(after).filter((key) => json(before[key]) !== json(after[key]));
}

function hasChanges(before: Snapshot, after: Snapshot): boolean {
  return changedKeys(before, after).length > 0;
}

function masked(options: AuditedOptions, values: Snapshot): Snapshot {
  if (!options.mask) return values;
  const out = { ...values };
  for (const [key, mask] of Object.entries(options.mask)) {
    if (typeof out[key] === 'string') out[key] = mask(out[key]);
  }
  return out;
}
