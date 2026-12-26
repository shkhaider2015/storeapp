import { InjectQueue } from '@nestjs/bullmq';
import { HttpStatus, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import { type Queue, QueueEvents } from 'bullmq';
import { AppConfig } from '../../../core/config/app-config.service';
import { DomainError } from '../../../core/http/domain-error';
import { QueueName } from '../../../core/queues/queue-names';
import { type DocumentRequest } from './order-documents.service';

export const DocumentJob = { RENDER: 'render' } as const;

/** Somebody waits at a printer: two quick tries, then they are told. */
const WAIT_MS = 25_000;
const OPTIONS = { attempts: 2, backoff: { type: 'fixed', delay: 1_000 } } as const;

/** Has the worker make a PDF, and waits for it. */
@Injectable()
export class DocumentJobs implements OnApplicationShutdown {
  private readonly logger = new Logger(DocumentJobs.name);
  private events?: QueueEvents;

  constructor(
    @InjectQueue(QueueName.DOCUMENTS) private readonly queue: Queue,
    private readonly config: AppConfig,
  ) {}

  /** `key` names the content, so two people who print the same paper share one job. */
  async render(request: DocumentRequest, key: string): Promise<{ key: string }> {
    const jobId = key.replace(/[^A-Za-z0-9-]/g, '_');
    const old = await this.queue.getJob(jobId);
    if (old && ((await old.isFailed()) || (await old.isCompleted()))) await old.remove();
    const events = this.listen();
    await events.waitUntilReady();
    const job = await this.queue.add(DocumentJob.RENDER, request, { ...OPTIONS, jobId });
    try {
      return (await job.waitUntilFinished(events, WAIT_MS)) as { key: string };
    } catch (err) {
      this.logger.warn({ err, jobId }, 'A document was not made in time');
      throw new DomainError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'The document could not be made; try again',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.events?.close();
  }

  private listen(): QueueEvents {
    if (!this.events) {
      this.events = new QueueEvents(QueueName.DOCUMENTS, {
        connection: { url: this.config.get('REDIS_URL') },
        prefix: 'bull',
      });
      this.events.on('error', (err) => this.logger.warn({ err }, 'Document queue events'));
    }
    return this.events;
  }
}
