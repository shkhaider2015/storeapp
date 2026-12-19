import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, type OnApplicationBootstrap } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AuditActorType, BUSINESS_TZ } from '@storeapp/shared';
import type { Job, Queue } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { AuditPartitionService } from '../../core/audit/audit-partitions.service';
import { type RequestContextStore, runWithActor } from '../../core/context/request-context';
import { QueueName } from '../../core/queues/queue-names';

export const MaintenanceJob = {
  AUDIT_PARTITIONS: 'audit-partitions',
} as const;

/** Housekeeping jobs on the maintenance queue (worker process only). */
@Processor(QueueName.MAINTENANCE)
export class MaintenanceProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(MaintenanceProcessor.name);

  constructor(
    @InjectQueue(QueueName.MAINTENANCE) private readonly queue: Queue,
    private readonly partitions: AuditPartitionService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {
    super();
  }

  /** Registers the repeatable jobs; upsert keeps one schedule however often the worker restarts. */
  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      MaintenanceJob.AUDIT_PARTITIONS,
      { pattern: '30 3 * * *', tz: BUSINESS_TZ },
      { name: MaintenanceJob.AUDIT_PARTITIONS },
    );
  }

  async process(job: Job): Promise<unknown> {
    return runWithActor(this.cls, { type: AuditActorType.JOB }, async () => {
      switch (job.name) {
        case MaintenanceJob.AUDIT_PARTITIONS: {
          const result = await this.partitions.ensurePartitions();
          if (result.skipped.length) {
            Sentry.captureMessage(
              `audit_logs partitions skipped (rows in default partition): ${result.skipped.join(', ')}`,
              'error',
            );
          }
          return result;
        }
        default:
          this.logger.warn({ job: job.name }, 'Unknown maintenance job');
          return undefined;
      }
    });
  }
}
