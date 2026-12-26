import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Queue } from 'bullmq';
import { QueueName } from '../../../core/queues/queue-names';
import { BookingRequestedEvent, LabelNeededEvent } from '../events/shipment.events';

export const ShipmentJob = { BOOK: 'book', LABEL: 'label', SWEEP: 'sweep' } as const;

export interface BookJob {
  shipmentId: string;
}
export interface LabelJob {
  shipmentId: string;
  revision: number;
}

/** Puts courier calls on the queue. The job ID says what for, so asking twice is asking once. */
@Injectable()
export class ShipmentJobs {
  constructor(@InjectQueue(QueueName.COURIER_BOOKING) private readonly queue: Queue) {}

  @OnEvent(BookingRequestedEvent.NAME)
  async book({ shipmentId, attempts }: Omit<BookingRequestedEvent, 'name'>): Promise<void> {
    await this.add(ShipmentJob.BOOK, `book-${shipmentId}-${attempts}`, { shipmentId });
  }

  @OnEvent(LabelNeededEvent.NAME)
  async label({ shipmentId, revision }: Omit<LabelNeededEvent, 'name'>): Promise<void> {
    await this.add(ShipmentJob.LABEL, `label-${shipmentId}-${revision}`, { shipmentId, revision });
  }

  private async add(name: string, jobId: string, data: BookJob | LabelJob): Promise<void> {
    // One that ended (its attempts used up) would keep the ID and block this one.
    const old = await this.queue.getJob(jobId);
    if (old && ((await old.isFailed()) || (await old.isCompleted()))) await old.remove();
    await this.queue.add(name, data, { jobId });
  }
}
