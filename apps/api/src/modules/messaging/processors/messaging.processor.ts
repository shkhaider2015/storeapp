import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  AuditActorType,
  MESSAGE_EVENTS,
  MessageChannel,
  type MessageEvent,
  MessageStatus,
} from '@storeapp/shared';
import type { Job } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { type RequestContextStore, runWithActor } from '../../../core/context/request-context';
import { QueueName } from '../../../core/queues/queue-names';
import { type MessageLog } from '../entities/message-log.entity';
import {
  MESSAGING_PROVIDER,
  type MessagingProvider,
} from '../providers/messaging-provider.interface';
import { MessageLogService } from '../services/message-log.service';
import { type MessageValues } from '../services/message-renderer';
import { MessageSender, type Transport } from '../services/message-sender.service';
import { MessageTemplatesService } from '../services/message-templates.service';
import { type MessageJob, MessagingJob, MessagingService } from '../services/messaging.service';

const DEFAULT_FALLBACK_SECONDS = 600;
const NOT_ARRIVED: readonly MessageStatus[] = [
  MessageStatus.SENT,
  MessageStatus.FAILED,
  MessageStatus.UNDELIVERED,
];

/**
 * Sends SMS and WhatsApp messages (worker only). An SMS that fails, or is not reported as
 * delivered in time, is sent once more over WhatsApp (docs/07-integrations.md §3).
 */
@Processor(QueueName.MESSAGING, { concurrency: 5 })
export class MessagingProcessor extends WorkerHost {
  private readonly logger = new Logger(MessagingProcessor.name);
  private readonly transport: Transport;

  constructor(
    @Inject(MESSAGING_PROVIDER) private readonly provider: MessagingProvider,
    private readonly sender: MessageSender,
    private readonly messaging: MessagingService,
    private readonly templates: MessageTemplatesService,
    private readonly logs: MessageLogService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {
    super();
    this.transport = {
      name: provider.name,
      send: (log, message) =>
        provider.send({
          messageId: log.id,
          channel: log.channel === MessageChannel.WHATSAPP ? 'WHATSAPP' : 'SMS',
          to: log.recipient,
          body: message.text,
          templateRef: message.templateRef,
          templateVariables: message.templateVariables,
          validForSeconds: MESSAGE_EVENTS[log.templateEvent as MessageEvent].validForSeconds,
        }),
    };
  }

  async process(job: Job<MessageJob>): Promise<void> {
    await runWithActor(this.cls, { type: AuditActorType.JOB }, async () => {
      const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      try {
        if (job.name === MessagingJob.SEND) await this.send(job.data, lastAttempt);
        else if (job.name === MessagingJob.CHECK_DELIVERY) await this.checkDelivery(job.data);
        else this.logger.warn({ job: job.name }, 'Unknown messaging job');
      } catch (err) {
        if (lastAttempt) Sentry.captureException(err);
        throw err;
      }
    });
  }

  async send(job: MessageJob, lastAttempt: boolean): Promise<void> {
    const { log, status, mayFallBack } = await this.sender.deliver(
      job,
      this.transport,
      lastAttempt,
    );
    if (!log || !mayFallBack || log.channel !== MessageChannel.SMS) return;
    if (status === MessageStatus.DELIVERED) return;
    const failed = status !== MessageStatus.SENT;
    if (failed) {
      await this.fallBack(log, job.values);
    } else if (this.provider.capabilities.deliveryReports) {
      const { fallbackAfterSeconds } = MESSAGE_EVENTS[log.templateEvent as MessageEvent];
      await this.messaging.scheduleDeliveryCheck(
        job,
        fallbackAfterSeconds ?? DEFAULT_FALLBACK_SECONDS,
      );
    }
  }

  async checkDelivery({ messageId, values }: MessageJob): Promise<void> {
    const log = await this.logs.find(messageId);
    if (log && NOT_ARRIVED.includes(log.status)) await this.fallBack(log, values);
  }

  private async fallBack(log: MessageLog, values: MessageValues): Promise<void> {
    if (!this.provider.capabilities.whatsapp) return;
    if (await this.messaging.isFallbackCancelled(log.id)) return;
    const template = await this.templates.findActive(
      log.templateEvent as MessageEvent,
      MessageChannel.WHATSAPP,
      log.locale,
    );
    if (!template) return;
    const id = await this.messaging.sendFallback(log, values);
    if (id) this.logger.log({ messageId: id, fallbackOf: log.id }, 'Trying WhatsApp instead');
  }
}
