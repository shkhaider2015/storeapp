import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { INTERNAL_KEY_HEADER } from '@storeapp/shared';
import type { Job } from 'bullmq';
import { AppConfig } from '../../core/config/app-config.service';
import { QueueName } from '../../core/queues/queue-names';
import { type RevalidateJobData } from './web-cache.service';

const TIMEOUT_MS = 10_000;

/** Calls `POST /api/revalidate` on every web instance; each has its own cache (worker only). */
@Processor(QueueName.REVALIDATE)
export class RevalidateProcessor extends WorkerHost {
  private readonly logger = new Logger(RevalidateProcessor.name);

  constructor(private readonly config: AppConfig) {
    super();
  }

  async process(job: Job<RevalidateJobData>): Promise<{ skipped: boolean }> {
    const secret = this.config.get('INTERNAL_API_SECRET');
    if (!secret) {
      this.logger.debug('INTERNAL_API_SECRET is not set: cached pages expire by time only');
      return { skipped: true };
    }
    try {
      // All of them even if one fails; the retry repeats it for the others, which is harmless.
      const results = await Promise.allSettled(
        this.config.get('WEB_REVALIDATE_URLS').map((url) => this.expire(url, secret, job.data)),
      );
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) throw failed.reason;
    } catch (err) {
      if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) Sentry.captureException(err);
      throw err;
    }
    return { skipped: false };
  }

  private async expire(origin: string, secret: string, { tags }: RevalidateJobData): Promise<void> {
    const res = await fetch(new URL('/api/revalidate', origin), {
      method: 'POST',
      headers: { 'content-type': 'application/json', [INTERNAL_KEY_HEADER]: secret },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Web cache refresh at ${origin} answered ${res.status}`);
  }
}
