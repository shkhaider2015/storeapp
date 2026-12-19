import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as Sentry from '@sentry/nestjs';
import { DataSource, type EntityManager } from 'typeorm';

export interface DomainEvent {
  /** Event name listeners subscribe to, e.g. `status.changed.order`. */
  readonly name: string;
}

export interface Tx {
  readonly manager: EntityManager;
  /** Queue an event to publish only after the transaction commits. */
  publishAfterCommit(event: DomainEvent): void;
}

/**
 * Runs work in one database transaction and publishes the domain events it queued
 * after the commit, so listeners never see uncommitted data and a rollback publishes
 * nothing. Listeners that do external work should enqueue a BullMQ job.
 */
@Injectable()
export class TransactionService {
  private readonly logger = new Logger(TransactionService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly events: EventEmitter2,
  ) {}

  async run<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    const pending: DomainEvent[] = [];
    const result = await this.dataSource.transaction((manager) =>
      work({ manager, publishAfterCommit: (event) => pending.push(event) }),
    );
    for (const event of pending) {
      try {
        await this.events.emitAsync(event.name, event);
      } catch (err) {
        // The transaction is already committed: report, don't fail the request.
        this.logger.error({ err, event: event.name }, 'Domain event listener failed');
        Sentry.captureException(err);
      }
    }
    return result;
  }
}
