import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ActorType,
  ErrorCode,
  findTransition,
  type StateMachineDefinition,
  type StatusEntityType,
} from '@storeapp/shared';
import { AuditService } from '../audit/audit.service';
import { DomainError } from '../http/domain-error';
import { StatusHistory } from './status-history.entity';
import { type DomainEvent, type Tx } from './transaction.service';

const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

export interface Actor {
  type: ActorType;
  id?: string | null;
}

export interface TransitionRequest<S extends string> {
  machine: StateMachineDefinition<S>;
  entityType: StatusEntityType;
  /** Table and columns of the record; code constants, never user input. */
  target: {
    table: string;
    id: string;
    statusColumn?: string;
    /** Column holding the optimistic-lock version, or null when the table has none. */
    versionColumn?: string | null;
    /** When given, the change fails with VERSION_CONFLICT if the row moved on. */
    expectedVersion?: number;
  };
  /** The status the caller loaded; the update only applies if it is still current. */
  from: S;
  event: string;
  actor: Actor;
  orderId?: string | null;
  reasonCode?: string;
  note?: string;
  metadata?: Record<string, unknown>;
}

export class StatusChangedEvent<S extends string = string> implements DomainEvent {
  readonly name: string;

  constructor(
    readonly machine: string,
    readonly entityType: StatusEntityType,
    readonly entityId: string,
    readonly from: S,
    readonly to: S,
    readonly event: string,
    readonly actor: Actor,
    readonly orderId: string | null,
  ) {
    this.name = `status.changed.${machine}`;
  }
}

/**
 * The only way to change a status column (CLAUDE.md rule 6). In the caller's
 * transaction it checks the transition table, updates the row only if its status
 * (and version) are unchanged, writes status_history, and queues a StatusChangedEvent
 * published after commit. Business guards (permissions, serviceability, separation of
 * duties) are checked by the calling service before this. The raw UPDATE bypasses the
 * AuditSubscriber, so the change is audited here, in the same transaction.
 */
@Injectable()
export class StateMachineService {
  constructor(private readonly audit: AuditService) {}

  async transition<S extends string>(
    tx: Tx,
    req: TransitionRequest<S>,
  ): Promise<{ from: S; to: S }> {
    const { machine, target, from, event, actor } = req;
    const statusColumn = target.statusColumn ?? 'status';
    const versionColumn = target.versionColumn === undefined ? 'version' : target.versionColumn;
    for (const name of [target.table, statusColumn, versionColumn]) {
      if (name !== null && !IDENTIFIER.test(name))
        throw new Error(`Invalid SQL identifier: ${name}`);
    }

    const transition = findTransition(machine, from, event);
    if (!transition) {
      throw DomainError.conflict(
        ErrorCode.INVALID_STATUS_TRANSITION,
        `Cannot apply ${event} to a ${machine.name} in status ${from}`,
      );
    }
    if (!transition.actors.includes(actor.type)) {
      throw new DomainError(
        ErrorCode.STATUS_ACTOR_NOT_ALLOWED,
        `${actor.type} cannot apply ${event} to a ${machine.name}`,
        HttpStatus.FORBIDDEN,
      );
    }

    const sets = [`"${statusColumn}" = $1`];
    if (versionColumn) sets.push(`"${versionColumn}" = "${versionColumn}" + 1`);
    const where = [`id = $2`, `"${statusColumn}" = $3`];
    const params: unknown[] = [transition.to, target.id, from];
    if (versionColumn && target.expectedVersion !== undefined) {
      params.push(target.expectedVersion);
      where.push(`"${versionColumn}" = $${params.length}`);
    }

    const [, affected] = (await tx.manager.query(
      `UPDATE "${target.table}" SET ${sets.join(', ')} WHERE ${where.join(' AND ')}`,
      params,
    )) as [unknown, number];

    if (affected !== 1) {
      const versionMismatch = target.expectedVersion !== undefined;
      throw DomainError.conflict(
        versionMismatch ? ErrorCode.VERSION_CONFLICT : ErrorCode.STATUS_CHANGED_CONCURRENTLY,
        versionMismatch
          ? 'The record was changed by someone else. Reload and try again.'
          : `The ${machine.name} is no longer in status ${from}`,
      );
    }

    await tx.manager.save(
      tx.manager.create(StatusHistory, {
        entityType: req.entityType,
        entityId: target.id,
        orderId: req.orderId ?? null,
        field: statusColumn,
        fromStatus: from,
        toStatus: transition.to,
        event,
        actorType: actor.type,
        actorId: actor.id ?? null,
        reasonCode: req.reasonCode ?? null,
        note: req.note ?? null,
        metadata: req.metadata ?? {},
      }),
    );

    await this.audit.record(
      {
        action: `${req.entityType.toLowerCase()}.status_change`,
        entityType: req.entityType.toLowerCase(),
        entityId: target.id,
        before: { [statusColumn]: from },
        after: { [statusColumn]: transition.to },
        metadata: {
          event,
          ...(req.reasonCode && { reasonCode: req.reasonCode }),
          ...(req.orderId && { orderId: req.orderId }),
        },
        // The actor the transition was checked against; IP and request ID come from context.
        actor: { type: actor.type, id: actor.id ?? null },
      },
      tx.manager,
    );

    tx.publishAfterCommit(
      new StatusChangedEvent(
        machine.name,
        req.entityType,
        target.id,
        from,
        transition.to,
        event,
        actor,
        req.orderId ?? null,
      ),
    );
    return { from, to: transition.to };
  }
}
