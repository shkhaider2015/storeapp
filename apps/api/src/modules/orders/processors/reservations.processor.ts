import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AuditActorType, BUSINESS_TZ } from '@storeapp/shared';
import type { Job, Queue } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { type RequestContextStore, runWithActor } from '../../../core/context/request-context';
import { QueueName } from '../../../core/queues/queue-names';
import { OrderExpiryService } from '../services/order-expiry.service';
import { type ExpireOrderJob, ReservationJob } from '../services/reservations.service';

/** Ends orders that waited too long for a payment or a confirmation (worker only). */
@Processor(QueueName.RESERVATIONS)
export class ReservationsProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReservationsProcessor.name);

  constructor(
    @InjectQueue(QueueName.RESERVATIONS) private readonly queue: Queue,
    private readonly expiry: OrderExpiryService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      ReservationJob.SWEEP,
      { pattern: '*/5 * * * *', tz: BUSINESS_TZ },
      { name: ReservationJob.SWEEP },
    );
    await this.queue.upsertJobScheduler(
      ReservationJob.COD_TIMEOUT,
      { pattern: '10 * * * *', tz: BUSINESS_TZ },
      { name: ReservationJob.COD_TIMEOUT },
    );
  }

  async process(job: Job): Promise<unknown> {
    return runWithActor(this.cls, { type: AuditActorType.JOB }, async () => {
      try {
        switch (job.name) {
          case ReservationJob.EXPIRE:
            return { cancelled: await this.expiry.expire((job.data as ExpireOrderJob).orderId) };
          case ReservationJob.SWEEP:
            return { cancelled: await this.expiry.sweep() };
          case ReservationJob.COD_TIMEOUT:
            return { cancelled: await this.expiry.cancelUnconfirmed() };
          default:
            this.logger.warn({ job: job.name }, 'Unknown reservations job');
            return undefined;
        }
      } catch (err) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) Sentry.captureException(err);
        throw err;
      }
    });
  }
}
