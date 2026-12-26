import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { QueueName } from '../../../core/queues/queue-names';

export const CourierCitySyncJob = {
  /** Every configured courier, every night. */
  SYNC_ALL: 'sync-all',
  /** One courier, when staff ask or it was never synced. */
  SYNC: 'sync',
} as const;

export interface SyncCourierJob {
  courierId: string;
}

/** Asks the worker to fetch a courier's city list: it calls the courier, so not in a request. */
@Injectable()
export class CourierCitySync {
  constructor(@InjectQueue(QueueName.COURIER_CITY_SYNC) private readonly queue: Queue) {}

  async request(courierId: string): Promise<void> {
    await this.queue.add(CourierCitySyncJob.SYNC, { courierId } satisfies SyncCourierJob, {
      // One waiting sync per courier is enough.
      deduplication: { id: `sync-${courierId}` },
    });
  }
}
