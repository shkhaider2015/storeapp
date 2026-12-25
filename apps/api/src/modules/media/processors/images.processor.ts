import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AuditActorType, BUSINESS_TZ } from '@storeapp/shared';
import { type Job, type Queue, UnrecoverableError } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { type RequestContextStore, runWithActor } from '../../../core/context/request-context';
import { QueueName } from '../../../core/queues/queue-names';
import { ImageDecodeError } from '../services/image-file';
import { ImageJob, type ImageJobData } from '../services/image-jobs';
import { ImageProcessingService } from '../services/image-processing.service';

/** Image jobs (worker only). Two at a time: a large original takes a lot of memory. */
@Processor(QueueName.IMAGES, { concurrency: 2 })
export class ImagesProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(ImagesProcessor.name);

  constructor(
    @InjectQueue(QueueName.IMAGES) private readonly queue: Queue,
    private readonly images: ImageProcessingService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      ImageJob.SWEEP,
      { pattern: '*/30 * * * *', tz: BUSINESS_TZ },
      { name: ImageJob.SWEEP },
    );
  }

  process(job: Job<ImageJobData>): Promise<unknown> {
    return runWithActor(this.cls, { type: AuditActorType.JOB }, async () => {
      switch (job.name) {
        case ImageJob.PROCESS:
          return this.processImage(job);
        case ImageJob.PURGE:
          return this.reporting(job, () => this.images.purge(job.data.imageId));
        case ImageJob.SWEEP:
          return this.reporting(job, () => this.images.sweep());
        default:
          this.logger.warn({ job: job.name }, 'Unknown image job');
          return undefined;
      }
    });
  }

  private async processImage(job: Job<ImageJobData>): Promise<boolean> {
    const { imageId } = job.data;
    try {
      return await this.images.process(imageId);
    } catch (err) {
      // A damaged file is the uploader's problem, not ours: mark it, don't retry or alert.
      if (err instanceof ImageDecodeError) {
        this.logger.warn({ err, imageId }, 'Image could not be decoded');
        await this.images.fail(imageId);
        throw new UnrecoverableError(err.message);
      }
      if (isLastAttempt(job)) {
        Sentry.captureException(err);
        await this.images.fail(imageId);
      }
      throw err;
    }
  }

  private async reporting<T>(job: Job, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (isLastAttempt(job)) Sentry.captureException(err);
      throw err;
    }
  }
}

const isLastAttempt = (job: Job) => job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
