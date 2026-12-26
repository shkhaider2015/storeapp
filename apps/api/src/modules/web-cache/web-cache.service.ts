import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { Queue } from 'bullmq';
import { QueueName } from '../../core/queues/queue-names';

export const REVALIDATE_JOB = 'expire-tags';

export interface RevalidateJobData {
  /** `WebCacheTag` values. */
  tags: string[];
}

/** Tells the web app that data it has cached is out of date (docs/01-architecture.md §7). */
@Injectable()
export class WebCacheService {
  private readonly logger = new Logger(WebCacheService.name);

  constructor(@InjectQueue(QueueName.REVALIDATE) private readonly queue: Queue) {}

  /** Call after the change is committed. Never fails: cached pages expire by themselves too. */
  async expire(tags: readonly string[]): Promise<void> {
    const data: RevalidateJobData = { tags: [...new Set(tags)] };
    if (!data.tags.length) return;
    try {
      await this.queue.add(REVALIDATE_JOB, data);
    } catch (err) {
      this.logger.error({ err }, 'Could not queue the web cache refresh');
      Sentry.captureException(err);
    }
  }
}
