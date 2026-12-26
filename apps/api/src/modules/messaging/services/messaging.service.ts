import { InjectQueue } from '@nestjs/bullmq';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type Locale, MessageChannel, type MessageEvent } from '@storeapp/shared';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { DomainError } from '../../../core/http/domain-error';
import { QueueName } from '../../../core/queues/queue-names';
import { REDIS } from '../../../core/redis/redis.module';
import {
  MESSAGING_PROVIDER,
  type MessagingProvider,
} from '../providers/messaging-provider.interface';
import { MessageLogService, type NewMessageLog } from './message-log.service';
import { type MessageValues } from './message-renderer';

export const MessagingJob = {
  /** Send one message. */
  SEND: 'send',
  /** Has the SMS arrived? If not, try WhatsApp. */
  CHECK_DELIVERY: 'check-delivery',
} as const;

/**
 * The placeholder values travel in the job, because codes and links are not in the database.
 * The job goes when it completes, and a failed one after a day.
 */
export interface MessageJob {
  messageId: string;
  values: MessageValues;
}

export interface CustomerMessage {
  event: MessageEvent;
  channel: MessageChannel;
  /** E.164 number or email address. */
  to: string;
  locale: Locale;
  values: MessageValues;
  customerId?: string | null;
  orderId?: string;
}

const JOB_OPTIONS = { removeOnComplete: true, removeOnFail: { age: 24 * 3600 } } as const;
const NO_FALLBACK_TTL_SECONDS = 3600;
const noFallbackKey = (messageId: string) => `msg:no-fallback:${messageId}`;
const checkJobId = (messageId: string) => `check-${messageId}`;

/**
 * Sends customer messages (docs/07-integrations.md §3-4). Every message is logged and queued;
 * the worker renders the template and talks to the provider.
 */
@Injectable()
export class MessagingService {
  constructor(
    @InjectQueue(QueueName.MESSAGING) private readonly messaging: Queue<MessageJob>,
    @InjectQueue(QueueName.EMAIL) private readonly email: Queue,
    @Inject(MESSAGING_PROVIDER) private readonly provider: MessagingProvider,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly logs: MessageLogService,
  ) {}

  /** 503 when no SMS provider is set up: better than a code that never comes. */
  assertSmsConfigured(): void {
    if (this.provider.capabilities.sms) return;
    throw new DomainError(
      ErrorCode.NOT_CONFIGURED,
      'Text messages are not configured',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }

  /** Returns the message id. */
  async send({ event, to, values, ...message }: CustomerMessage): Promise<string> {
    const id = await this.enqueue({ ...message, templateEvent: event, recipient: to }, values);
    return id!; // null only for a second fallback
  }

  /** The WhatsApp copy of an SMS that did not arrive; at most one, whoever notices first. */
  async sendFallback(
    original: { id: string } & NewMessageLog,
    values: MessageValues,
  ): Promise<string | null> {
    const { id, recipient, templateEvent, locale, customerId, orderId } = original;
    return this.enqueue(
      {
        channel: MessageChannel.WHATSAPP,
        recipient,
        templateEvent,
        locale,
        customerId,
        orderId,
        fallbackOfId: id,
      },
      values,
    );
  }

  async scheduleDeliveryCheck(job: MessageJob, delaySeconds: number): Promise<void> {
    await this.messaging.add(MessagingJob.CHECK_DELIVERY, job, {
      ...JOB_OPTIONS,
      jobId: checkJobId(job.messageId),
      delay: delaySeconds * 1000,
    });
  }

  /** The provider reported a failure: don't wait for the timer. */
  async checkDeliveryNow(messageId: string): Promise<void> {
    const job = await this.messaging.getJob(checkJobId(messageId));
    if (job && (await job.isDelayed())) await job.promote();
  }

  /** The message is no longer needed (its code was used, or replaced by a new one). */
  async cancelFallback(messageId: string): Promise<void> {
    await this.redis.set(noFallbackKey(messageId), '1', 'EX', NO_FALLBACK_TTL_SECONDS);
    await this.messaging.remove(checkJobId(messageId));
  }

  async isFallbackCancelled(messageId: string): Promise<boolean> {
    return (await this.redis.exists(noFallbackKey(messageId))) === 1;
  }

  private async enqueue(input: NewMessageLog, values: MessageValues): Promise<string | null> {
    const log = await this.logs.create(input);
    if (!log) return null;
    const job: MessageJob = { messageId: log.id, values };
    const email = input.channel === MessageChannel.EMAIL;
    await (email ? this.email : this.messaging).add(MessagingJob.SEND, job, {
      ...JOB_OPTIONS,
      jobId: log.id,
      attempts: email ? 5 : 3,
    });
    return log.id;
  }
}
