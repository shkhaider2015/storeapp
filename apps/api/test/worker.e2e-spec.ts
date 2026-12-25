import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Job, Queue } from 'bullmq';
import { QueueName } from '../src/core/queues/queue-names';
import {
  MaintenanceJob,
  MaintenanceProcessor,
} from '../src/modules/maintenance/maintenance.processor';
import { WorkerModule } from '../src/worker.module';

describe('Worker process (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    await app.init();
  });
  afterAll(() => app.close());

  it('boots and schedules the daily audit partition job in Asia/Karachi', async () => {
    const queue = app.get<Queue>(getQueueToken(QueueName.MAINTENANCE));
    const scheduler = await queue.getJobScheduler(MaintenanceJob.AUDIT_PARTITIONS);
    expect(scheduler).toMatchObject({ pattern: '30 3 * * *', tz: 'Asia/Karachi' });
  });

  it('runs the audit partition job', async () => {
    const result = await app
      .get(MaintenanceProcessor)
      .process({ name: MaintenanceJob.AUDIT_PARTITIONS } as Job);
    expect(result).toMatchObject({ skipped: [] });
  });

  it('checks the stock ledger every night in Asia/Karachi', async () => {
    const queue = app.get<Queue>(getQueueToken(QueueName.MAINTENANCE));
    const scheduler = await queue.getJobScheduler(MaintenanceJob.INVENTORY_LEDGER);
    expect(scheduler).toMatchObject({ pattern: '0 4 * * *', tz: 'Asia/Karachi' });
    const result = await app
      .get(MaintenanceProcessor)
      .process({ name: MaintenanceJob.INVENTORY_LEDGER } as Job);
    expect(result).toEqual({ mismatches: [] });
  });
});
