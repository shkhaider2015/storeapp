import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { QueueName } from '../../../core/queues/queue-names';
import { REDIS } from '../../../core/redis/redis.module';

export const ReservationJob = {
  /** The payment window of one order is over. */
  EXPIRE: 'expire-order',
  /** Orders whose EXPIRE job got lost. */
  SWEEP: 'sweep-expired',
  /** Cash on delivery nobody confirmed in time. */
  COD_TIMEOUT: 'cod-timeout',
} as const;

export interface ExpireOrderJob {
  orderId: string;
}

const reservationKey = (orderId: string) => `resv:order:${orderId}`;
const jobId = (orderId: string) => `expire-${orderId}`;

/**
 * How long an unpaid order keeps its stock (docs/11-workflows.md §2). The stock itself is
 * already taken in PostgreSQL; Redis holds the expiry and the job that ends it. Losing either
 * is harmless: the sweeper finds the order in the database.
 */
@Injectable()
export class ReservationsService {
  private readonly logger = new Logger(ReservationsService.name);

  constructor(
    @InjectQueue(QueueName.RESERVATIONS) private readonly queue: Queue,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** After the order is committed. */
  async hold(
    orderId: string,
    items: readonly { variantId: string; quantity: number }[],
    expiresAt: Date,
  ): Promise<void> {
    const delay = Math.max(0, expiresAt.getTime() - Date.now());
    try {
      await this.redis.set(
        reservationKey(orderId),
        JSON.stringify(Object.fromEntries(items.map((i) => [i.variantId, i.quantity]))),
        'PX',
        Math.max(delay, 1),
      );
      const job: ExpireOrderJob = { orderId };
      await this.queue.add(ReservationJob.EXPIRE, job, { jobId: jobId(orderId), delay });
    } catch (err) {
      this.logger.error({ err, orderId }, 'Reservation expiry not scheduled; the sweeper will');
      Sentry.captureException(err);
    }
  }

  /** Paid, switched to cash on delivery or cancelled: nothing expires any more. */
  async end(orderId: string): Promise<void> {
    await this.redis.del(reservationKey(orderId));
    // A job that is running right now cannot be removed; it finds nothing to do.
    await this.queue.remove(jobId(orderId)).catch(() => 0);
  }
}
