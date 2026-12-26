import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AuditActorType } from '@storeapp/shared';
import type { Job } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { type RequestContextStore, runWithActor } from '../../../core/context/request-context';
import { QueueName } from '../../../core/queues/queue-names';
import { DocumentJob } from '../services/document-jobs.service';
import { type DocumentRequest, OrderDocumentsService } from '../services/order-documents.service';

/** Prints documents (worker only). */
@Processor(QueueName.DOCUMENTS, { concurrency: 2 })
export class DocumentsProcessor extends WorkerHost {
  private readonly logger = new Logger(DocumentsProcessor.name);

  constructor(
    private readonly documents: OrderDocumentsService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {
    super();
  }

  async process(job: Job): Promise<unknown> {
    if (job.name !== DocumentJob.RENDER) {
      this.logger.warn({ job: job.name }, 'Unknown document job');
      return undefined;
    }
    return runWithActor(this.cls, { type: AuditActorType.JOB }, async () => {
      try {
        return await this.documents.render(job.data as DocumentRequest);
      } catch (err) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) Sentry.captureException(err);
        throw err;
      }
    });
  }
}
