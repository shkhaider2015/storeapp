import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Queue } from 'bullmq';
import { QueueName } from '../../../core/queues/queue-names';
import { ImageDeletedEvent, ImageUploadedEvent } from '../events/image.events';

export const ImageJob = {
  /** Generate the renditions of an upload. */
  PROCESS: 'process',
  /** Remove a deleted image's files and row. */
  PURGE: 'purge',
  SWEEP: 'sweep',
} as const;
export type ImageJob = (typeof ImageJob)[keyof typeof ImageJob];

export interface ImageJobData {
  imageId: string;
}

/** Queues the worker's jobs once the change is committed; the sweep covers a lost one. */
@Injectable()
export class ImageJobsListener {
  constructor(@InjectQueue(QueueName.IMAGES) private readonly queue: Queue<ImageJobData>) {}

  @OnEvent(ImageUploadedEvent.NAME)
  async onUploaded({ imageId }: ImageUploadedEvent): Promise<void> {
    await this.queue.add(ImageJob.PROCESS, { imageId });
  }

  @OnEvent(ImageDeletedEvent.NAME)
  async onDeleted({ imageId }: ImageDeletedEvent): Promise<void> {
    await this.queue.add(ImageJob.PURGE, { imageId });
  }
}
