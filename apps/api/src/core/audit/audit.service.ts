import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { auditDiff, type AuditActorType, redact } from '@storeapp/shared';
import { ClsService } from 'nestjs-cls';
import { isIP } from 'node:net';
import { DataSource, type EntityManager } from 'typeorm';
import {
  type ContextActor,
  currentActor,
  type RequestContextStore,
} from '../context/request-context';
import { AuditLog } from './audit-log.entity';

export interface AuditEntry {
  action: string;
  entityType?: string | null;
  entityId?: string | number | null;
  /** Snapshots; the diff is computed from them. Both are redacted before storing. */
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
  /** Defaults to the actor in the request/job context. */
  actor?: { type: AuditActorType; id?: string | null; roles?: string[] };
}

/**
 * Writes audit_logs rows (CLAUDE.md rule 15). Actor, IP, user agent and request ID
 * come from the request context. Pass the transaction's manager so the entry commits
 * or rolls back with the change it records.
 */
@Injectable()
export class AuditService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly cls: ClsService<RequestContextStore>,
  ) {}

  async record(entry: AuditEntry, manager: EntityManager = this.dataSource.manager): Promise<void> {
    const contextActor = currentActor(this.cls);
    const actor: ContextActor = entry.actor
      ? {
          type: entry.actor.type,
          id: entry.actor.id ?? undefined,
          // Same person as the request's actor: keep their roles.
          roles:
            entry.actor.roles ??
            (sameActor(entry.actor, contextActor) ? contextActor.roles : undefined),
        }
      : contextActor;
    const active = this.cls.isActive();
    const ip = active ? this.cls.get('ip') : undefined;
    const before = entry.before ?? null;
    const after = entry.after ?? null;
    const diff = before || after ? auditDiff(before, after) : null;

    // save(create()) because insert()'s typing cannot take jsonb records.
    await manager.save(
      manager.create(AuditLog, {
        actorType: actor.type,
        actorId: actor.id ?? null,
        actorRoles: actor.roles ?? [],
        action: entry.action,
        entityType: entry.entityType ?? null,
        entityId: entry.entityId == null ? null : String(entry.entityId),
        before: before && redact(before),
        after: after && redact(after),
        diff,
        ip: ip && isIP(ip) ? ip : null,
        userAgent: (active && this.cls.get('userAgent')) || null,
        requestId: (active && this.cls.getId()) || null,
        metadata: redact(entry.metadata ?? {}),
      }),
    );
  }
}

function sameActor(a: { type: string; id?: string | null }, b: ContextActor): boolean {
  return a.type === b.type && (a.id ?? undefined) === b.id;
}
