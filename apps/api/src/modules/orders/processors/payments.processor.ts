import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AuditActorType, BUSINESS_TZ } from '@storeapp/shared';
import type { Job, Queue } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { type RequestContextStore, runWithActor } from '../../../core/context/request-context';
import { QueueName } from '../../../core/queues/queue-names';
import {
  PaymentJob,
  type PaymentWebhookJob,
  PaymentWebhooksService,
} from '../services/payment-webhooks.service';

/** Handles the gateway's events and looks after payments it never told us about (worker only). */
@Processor(QueueName.PAYMENTS, { concurrency: 5 })
export class PaymentsProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(PaymentsProcessor.name);

  constructor(
    @InjectQueue(QueueName.PAYMENTS) private readonly queue: Queue,
    private readonly webhooks: PaymentWebhooksService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      PaymentJob.VERIFY_PENDING,
      { pattern: '*/5 * * * *', tz: BUSINESS_TZ },
      { name: PaymentJob.VERIFY_PENDING },
    );
  }

  async process(job: Job): Promise<unknown> {
    const webhook = job.name === PaymentJob.WEBHOOK;
    const type = webhook ? AuditActorType.WEBHOOK : AuditActorType.JOB;
    return runWithActor(this.cls, { type }, async () => {
      try {
        if (webhook) return await this.webhooks.process(job.data as PaymentWebhookJob);
        if (job.name === PaymentJob.VERIFY_PENDING) {
          return { verified: await this.webhooks.verifyPending() };
        }
        this.logger.warn({ job: job.name }, 'Unknown payments job');
        return undefined;
      } catch (err) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          Sentry.captureException(err);
          if (webhook) await this.webhooks.giveUp(job.data as PaymentWebhookJob);
        }
        throw err;
      }
    });
  }
}
