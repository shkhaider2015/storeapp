import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Job, Queue } from 'bullmq';
import { uuidv7 } from '../src/core/database/uuid';
import { QueueName } from '../src/core/queues/queue-names';
import { CourierCitySyncProcessor } from '../src/modules/couriers/processors/courier-city-sync.processor';
import { CourierCitySyncJob } from '../src/modules/couriers/services/courier-city-sync.service';
import {
  MaintenanceJob,
  MaintenanceProcessor,
} from '../src/modules/maintenance/maintenance.processor';
import { PaymentsProcessor } from '../src/modules/orders/processors/payments.processor';
import { ReservationsProcessor } from '../src/modules/orders/processors/reservations.processor';
import { PaymentJob } from '../src/modules/orders/services/payment-webhooks.service';
import { ReservationJob } from '../src/modules/orders/services/reservations.service';
import { CourierBookingProcessor } from '../src/modules/shipments/processors/courier-booking.processor';
import { ShipmentJob } from '../src/modules/shipments/services/shipment-jobs.service';
import { AppConfig } from '../src/core/config/app-config.service';
import { ChromiumPdfRenderer } from '../src/modules/documents/renderers/chromium-pdf.renderer';
import { documentPage } from '../src/modules/documents/templates/document-page';
import { html } from '../src/modules/documents/templates/html';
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

  it('fetches the couriers city lists every night at 03:00 Pakistan time', async () => {
    const queue = app.get<Queue>(getQueueToken(QueueName.COURIER_CITY_SYNC));
    const scheduler = await queue.getJobScheduler(CourierCitySyncJob.SYNC_ALL);
    expect(scheduler).toMatchObject({ pattern: '0 3 * * *', tz: 'Asia/Karachi' });
    const result = await app
      .get(CourierCitySyncProcessor)
      .process({ name: CourierCitySyncJob.SYNC_ALL } as Job);
    // Only the mock courier is configured; the others wait for their APIs.
    expect(result).toEqual({
      MOCK: {
        listed: expect.any(Number) as number,
        served: expect.any(Number) as number,
        unmatched: [],
      },
    });
  });

  it('looks for lost bookings and labels every five minutes', async () => {
    const queue = app.get<Queue>(getQueueToken(QueueName.COURIER_BOOKING));
    const scheduler = await queue.getJobScheduler(ShipmentJob.SWEEP);
    expect(scheduler).toMatchObject({ pattern: '*/5 * * * *', tz: 'Asia/Karachi' });
    const result = await app
      .get(CourierBookingProcessor)
      .process({ name: ShipmentJob.SWEEP, opts: {}, attemptsMade: 0 } as Job);
    expect(result).toEqual({
      bookings: expect.any(Number) as number,
      labels: expect.any(Number) as number,
    });
  });

  it('prints a page with Chromium, with its own fonts and without running scripts', async () => {
    const renderer = new ChromiumPdfRenderer(app.get(AppConfig));
    try {
      const page = await documentPage(
        html`<h1>Invoice</h1>
          <p>انوائس</p>`,
        'ur',
      );
      const pdf = await renderer.render(
        page.replace('</body>', '<script>document.body.remove()</script></body>'),
      );
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      const raw = pdf.toString('latin1');
      expect(raw).toMatch(/Nunito/);
      expect(raw).toMatch(/Nastaliq/);
    } finally {
      await renderer.onApplicationShutdown();
    }
  });
});
