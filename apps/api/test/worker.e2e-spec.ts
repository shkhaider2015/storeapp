import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Job, Queue } from 'bullmq';
import { uuidv7 } from '../src/core/database/uuid';
import { QueueName } from '../src/core/queues/queue-names';
import {
  MaintenanceJob,
  MaintenanceProcessor,
} from '../src/modules/maintenance/maintenance.processor';
import { PaymentsProcessor } from '../src/modules/orders/processors/payments.processor';
import { ReservationsProcessor } from '../src/modules/orders/processors/reservations.processor';
import { PaymentJob } from '../src/modules/orders/services/payment-webhooks.service';
import { ReservationJob } from '../src/modules/orders/services/reservations.service';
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

  it('looks for expired orders and forgotten payments every five minutes', async () => {
    const schedules = [
      [QueueName.RESERVATIONS, ReservationJob.SWEEP, '*/5 * * * *'],
      [QueueName.RESERVATIONS, ReservationJob.COD_TIMEOUT, '10 * * * *'],
      [QueueName.PAYMENTS, PaymentJob.VERIFY_PENDING, '*/5 * * * *'],
    ] as const;
    for (const [queue, job, pattern] of schedules) {
      const scheduler = await app.get<Queue>(getQueueToken(queue)).getJobScheduler(job);
      expect(scheduler).toMatchObject({ pattern, tz: 'Asia/Karachi' });
    }
    const reservations = app.get(ReservationsProcessor);
    for (const name of [ReservationJob.SWEEP, ReservationJob.COD_TIMEOUT]) {
      expect(await reservations.process({ name } as Job)).toEqual({
        cancelled: expect.any(Number) as number,
      });
    }
    const payments = app.get(PaymentsProcessor);
    expect(await payments.process({ name: PaymentJob.VERIFY_PENDING } as Job)).toEqual({
      verified: expect.any(Number) as number,
    });
  });

  it('expires an order from its own delayed job', async () => {
    const job = { name: ReservationJob.EXPIRE, data: { orderId: uuidv7() } } as Job;
    expect(await app.get(ReservationsProcessor).process(job)).toEqual({ cancelled: false });
  });
});
