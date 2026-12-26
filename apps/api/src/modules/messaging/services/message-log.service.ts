import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ActorType,
  findTransition,
  messageMachine,
  MessageStatus,
  StatusEntityType,
} from '@storeapp/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { StateMachineService } from '../../../core/state-machine/state-machine.service';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { WebhookEventStatus } from '../../webhooks/entities/webhook-event.entity';
import { WebhookEventsService } from '../../webhooks/webhook-events.service';
import { MessageLog } from '../entities/message-log.entity';
import { type DeliveryReport } from '../providers/messaging-provider.interface';

export type NewMessageLog = Pick<MessageLog, 'channel' | 'recipient' | 'templateEvent' | 'locale'> &
  Partial<Pick<MessageLog, 'id' | 'customerId' | 'orderId' | 'fallbackOfId'>>;

const EVENT: Record<Exclude<MessageStatus, 'QUEUED'>, string> = {
  SENT: 'SEND',
  DELIVERED: 'DELIVER',
  FAILED: 'FAIL',
  UNDELIVERED: 'UNDELIVER',
};

/** `message_logs`: one row per message, and what became of it. */
@Injectable()
export class MessageLogService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly stateMachine: StateMachineService,
    private readonly webhookEvents: WebhookEventsService,
  ) {}

  find(id: string): Promise<MessageLog | null> {
    return this.dataSource.manager.findOneBy(MessageLog, { id });
  }

  /**
   * Adds a message in QUEUED, or returns null when the row already exists: the same id
   * (a retried job), or a second fallback for one message.
   */
  async create(input: NewMessageLog): Promise<MessageLog | null> {
    const { manager } = this.dataSource;
    const log = manager.create(MessageLog, input);
    log.assignId();
    const result = await manager
      .createQueryBuilder()
      .insert()
      .into(MessageLog)
      .values(log)
      .orIgnore()
      .execute();
    return (result.raw as unknown[]).length ? this.find(log.id) : null;
  }

  async recordAttempt(id: string, bodyPreview: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE message_logs SET attempts = attempts + 1, body_preview = $2, updated_at = now()
        WHERE id = $1`,
      [id, bodyPreview],
    );
  }

  /** The provider took the message. Returns its status, which a fast report may have changed. */
  async recordSent(
    id: string,
    provider: string,
    providerMessageId: string | null,
  ): Promise<MessageStatus | null> {
    return this.tx.run(async (tx) => {
      const log = await this.lock(tx.manager, id);
      if (!log) return null;
      await tx.manager.update(MessageLog, id, { provider, providerMessageId });
      return this.move(tx, log, MessageStatus.SENT, ActorType.JOB);
    });
  }

  async recordFailure(
    id: string,
    error: { provider?: string; code: string; message: string },
  ): Promise<void> {
    await this.tx.run(async (tx) => {
      const log = await this.lock(tx.manager, id);
      if (!log) return;
      await tx.manager.update(MessageLog, id, {
        provider: error.provider ?? log.provider,
        errorCode: error.code,
        errorMessage: error.message,
      });
      await this.move(tx, log, MessageStatus.FAILED, ActorType.JOB);
    });
  }

  /**
   * Applies a delivery report once. Reports come in any order, so one that doesn't fit the
   * current status is recorded and ignored. Returns the message if its status changed.
   */
  async applyReport(source: string, report: DeliveryReport): Promise<MessageLog | null> {
    const { status, messageId } = report;
    if (!status || !messageId) return null;
    return this.tx.run(async (tx) => {
      const log = await this.lock(tx.manager, messageId);
      const ours =
        log && (!log.providerMessageId || log.providerMessageId === report.providerMessageId);
      const applies = ours && findTransition(messageMachine, log.status, EVENT[status]);
      const fresh = await this.webhookEvents.record(tx.manager, {
        source,
        eventId: report.eventId,
        payload: report,
        status: applies ? WebhookEventStatus.PROCESSED : WebhookEventStatus.IGNORED,
      });
      if (!fresh || !applies) return null;
      if (report.errorCode) {
        await tx.manager.update(MessageLog, messageId, { errorCode: report.errorCode });
      }
      log.status = await this.move(tx, log, status, ActorType.WEBHOOK);
      return log;
    });
  }

  private lock(manager: EntityManager, id: string): Promise<MessageLog | null> {
    return manager.findOne(MessageLog, { where: { id }, lock: { mode: 'pessimistic_write' } });
  }

  /** Moves the message on, unless a report already took it further. */
  private async move(
    tx: Tx,
    log: MessageLog,
    to: Exclude<MessageStatus, 'QUEUED'>,
    actor: ActorType,
  ): Promise<MessageStatus> {
    if (!findTransition(messageMachine, log.status, EVENT[to])) return log.status;
    const result = await this.stateMachine.transition(tx, {
      machine: messageMachine,
      entityType: StatusEntityType.MESSAGE,
      target: { table: 'message_logs', id: log.id, versionColumn: null },
      from: log.status,
      event: EVENT[to],
      actor: { type: actor },
      orderId: log.orderId,
    });
    return result.to;
  }
}
