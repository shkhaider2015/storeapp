import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AuditActorType, BUSINESS_TZ } from '@storeapp/shared';
import type { Job, Queue } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { type RequestContextStore, runWithActor } from '../../../core/context/request-context';
import { QueueName } from '../../../core/queues/queue-names';
import {
  CourierCitySync,
  CourierCitySyncJob,
  type SyncCourierJob,
} from '../services/courier-city-sync.service';
import { CourierCoverageService, type SyncResult } from '../services/courier-coverage.service';
import { CouriersService } from '../services/couriers.service';

/** Fetches the couriers' city lists (worker only; docs/05-api.md "Background queues"). */
@Processor(QueueName.COURIER_CITY_SYNC)
export class CourierCitySyncProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(CourierCitySyncProcessor.name);

  constructor(
    @InjectQueue(QueueName.COURIER_CITY_SYNC) private readonly queue: Queue,
    private readonly coverage: CourierCoverageService,
    private readonly couriers: CouriersService,
    private readonly sync: CourierCitySync,
    private readonly cls: ClsService<RequestContextStore>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      CourierCitySyncJob.SYNC_ALL,
      { pattern: '0 3 * * *', tz: BUSINESS_TZ },
      { name: CourierCitySyncJob.SYNC_ALL },
    );
    // A new installation can confirm orders without waiting for the night.
    for (const courierId of await this.coverage.neverSynced()) await this.sync.request(courierId);
  }

  async process(job: Job): Promise<unknown> {
    return runWithActor(this.cls, { type: AuditActorType.JOB }, async () => {
      try {
        switch (job.name) {
          case CourierCitySyncJob.SYNC:
            return await this.coverage.sync((job.data as SyncCourierJob).courierId);
          case CourierCitySyncJob.SYNC_ALL:
            return await this.syncAll();
          default:
            this.logger.warn({ job: job.name }, 'Unknown courier city sync job');
            return undefined;
        }
      } catch (err) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) Sentry.captureException(err);
        throw err;
      }
    });
  }

  /** One courier that fails does not keep the others from syncing. */
  private async syncAll(): Promise<Record<string, SyncResult | 'failed'>> {
    const results: Record<string, SyncResult | 'failed'> = {};
    for (const { courier, configured } of await this.couriers.list()) {
      if (!configured) continue;
      try {
        results[courier.code] = await this.coverage.sync(courier.id);
      } catch (err) {
        this.logger.error({ err, courier: courier.code }, 'Courier city sync failed');
        Sentry.captureException(err);
        results[courier.code] = 'failed';
      }
    }
    return results;
  }
}
