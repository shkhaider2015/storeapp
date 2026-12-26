import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AuditActorType, BUSINESS_TZ } from '@storeapp/shared';
import type { Job, Queue } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { type RequestContextStore, runWithActor } from '../../../core/context/request-context';
import { QueueName } from '../../../core/queues/queue-names';
import { CourierBookingService } from '../services/courier-booking.service';
import { type BookJob, type LabelJob, ShipmentJob } from '../services/shipment-jobs.service';

/** Books shipments and fetches their labels (worker only; docs/05-api.md "Background queues"). */
@Processor(QueueName.COURIER_BOOKING, { concurrency: 5 })
export class CourierBookingProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(CourierBookingProcessor.name);

  constructor(
    @InjectQueue(QueueName.COURIER_BOOKING) private readonly queue: Queue,
    private readonly booking: CourierBookingService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      ShipmentJob.SWEEP,
      { pattern: '*/5 * * * *', tz: BUSINESS_TZ },
      { name: ShipmentJob.SWEEP },
    );
  }

  async process(job: Job): Promise<unknown> {
    return runWithActor(this.cls, { type: AuditActorType.JOB }, async () => {
      const last = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      try {
        switch (job.name) {
          case ShipmentJob.BOOK:
            return { status: await this.booking.book((job.data as BookJob).shipmentId, last) };
          case ShipmentJob.LABEL: {
            const { shipmentId, revision } = job.data as LabelJob;
            return { stored: await this.booking.fetchLabel(shipmentId, revision) };
          }
          case ShipmentJob.SWEEP:
            return await this.booking.sweep();
          default:
            this.logger.warn({ job: job.name }, 'Unknown courier booking job');
            return undefined;
        }
      } catch (err) {
        if (last) Sentry.captureException(err);
        throw err;
      }
    });
  }
}
