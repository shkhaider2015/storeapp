import { getQueueToken } from '@nestjs/bullmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorCode, OrderStatus, SystemRole } from '@storeapp/shared';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { QueueName } from '../src/core/queues/queue-names';
import { REDIS } from '../src/core/redis/redis.module';
import { type ShipmentDto } from '../src/modules/shipments/dto/shipment.dto';
import { CourierBookingService } from '../src/modules/shipments/services/courier-booking.service';
import { adminOrder, mockCourier, placeOrder, syncMockCourier } from './support/admin-orders';
import { createPublishedProduct } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { codeOf, dataOf, fulfillmentOf, PARCEL, tasksOf, Warehouse } from './support/fulfillment';
import { createStaff, signIn, type StaffSession } from './support/staff';

/** Bookings with couriers: docs/03-state-machines.md §4 and docs/11-workflows.md §5. */
describe('Shipments (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let admin: StaffSession;
  let mock: string;
  let warehouse: Warehouse;
  let shirt: { variantId: string };

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    redis = app.get<Redis>(REDIS);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    shirt = await createPublishedProduct(db, admin, { stock: 1000 });
    mock = await syncMockCourier(app);
    warehouse = await Warehouse.open(app);
  });
  beforeEach(async () => {
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
  });
  afterEach(() => {
    mockCourier(app).rejects = null;
    mockCourier(app).unreachable = false;
  });
  afterAll(() => app.close());

  /** An order whose packer has the parcels in front of them. */
  const packing = async () => {
    const order = await placeOrder(app, shirt.variantId);
    const { version } = await adminOrder(admin, order.id);
    await admin.post(`/admin/orders/${order.id}/confirm`, { courierId: mock, version }).expect(200);
    await warehouse.advance(order.id, OrderStatus.VERIFIED);
    await warehouse.claim(warehouse.packer, order.id);
    return order;
  };
  const shipmentsOf = async (id: string) => (await fulfillmentOf(admin, id)).shipments;
  const failed = async (error = 'Phone number is not valid') => {
    const order = await packing();
    await warehouse.pack(warehouse.packer, order.id);
    mockCourier(app).rejects = error;
    await warehouse.runBooking(order.id);
    mockCourier(app).rejects = null;
    return { order, shipment: (await shipmentsOf(order.id))[0]! };
  };

  it('tells the courier what it needs, and keeps the exchange without personal data', async () => {
    const order = await packing();
    const { amounts, recipient } = await adminOrder(admin, order.id);
    const heavy = { ...PARCEL, weightGrams: 2_000 };
    await warehouse.pack(warehouse.packer, order.id, [PARCEL, heavy]);
    const twice = await warehouse.packer.session.post(
      `/admin/fulfillment/tasks/${await warehouse.taskId(order.id)}/packages`,
      { packages: [PARCEL] },
    );
    expect(codeOf(twice)).toBe(ErrorCode.BOOKING_IN_PROGRESS);
    await warehouse.runBooking(order.id);

    const [shipment] = await shipmentsOf(order.id);
    expect(shipment).toMatchObject({ status: 'BOOKED', codAmount: amounts.total, hasLabel: true });
    expect(mockCourier(app).booked.get(shipment!.trackingNumber!)).toMatchObject({
      reference: shipment!.id,
      orderNumber: order.orderNumber,
      recipient: { name: recipient.fullName, phone: recipient.phoneE164 },
      address: { cityCode: expect.stringMatching(/^MCK-/) as string },
      packages: [PARCEL, heavy],
      pieces: 2,
      codAmount: amounts.total,
      declaredValue: amounts.subtotal - amounts.discountTotal,
    });
    const [row] = (await db.query(`SELECT booking_request FROM shipments WHERE id = $1`, [
      shipment!.id,
    ])) as { booking_request: object }[];
    const kept = JSON.stringify(row!.booking_request);
    expect(kept).not.toContain(recipient.fullName);
    expect(kept).not.toContain(recipient.phoneE164);
    expect(kept).toContain(order.orderNumber);
  });

  it('puts bookings and labels on the queue, once each', async () => {
    const order = await packing();
    await warehouse.pack(warehouse.packer, order.id);
    const [shipment] = await shipmentsOf(order.id);
    const queue = app.get<Queue>(getQueueToken(QueueName.COURIER_BOOKING));
    expect((await queue.getJob(`book-${shipment!.id}-0`))!.data).toEqual({
      shipmentId: shipment!.id,
    });
    const booking = app.get(CourierBookingService);
    await booking.book(shipment!.id);
    expect((await queue.getJob(`label-${shipment!.id}-1`))!.data).toEqual({
      shipmentId: shipment!.id,
      revision: 1,
    });
    // Late or repeated jobs change nothing.
    expect(await booking.book(shipment!.id)).toBe('BOOKED');
    expect(await booking.fetchLabel(shipment!.id, 2)).toBe(false);
    expect(await booking.fetchLabel(shipment!.id, 1)).toBe(true);
    expect(await booking.fetchLabel(shipment!.id, 1)).toBe(false);
  });

  it('asks again for jobs that got lost', async () => {
    const order = await packing();
    await warehouse.pack(warehouse.packer, order.id);
    const [shipment] = await shipmentsOf(order.id);
    const queue = app.get<Queue>(getQueueToken(QueueName.COURIER_BOOKING));
    await (await queue.getJob(`book-${shipment!.id}-0`))!.remove();
    await db.query(
      `UPDATE shipments SET updated_at = now() - interval '10 minutes' WHERE id = $1`,
      [shipment!.id],
    );
    const { bookings } = await app.get(CourierBookingService).sweep();
    expect(bookings).toBeGreaterThanOrEqual(1);
    expect(await queue.getJob(`book-${shipment!.id}-0`)).toBeDefined();
  });

  it('tries an unreachable courier again, and gives up at the last attempt', async () => {
    const order = await packing();
    await warehouse.pack(warehouse.packer, order.id);
    const [shipment] = await shipmentsOf(order.id);
    const booking = app.get(CourierBookingService);
    mockCourier(app).unreachable = true;
    await expect(booking.book(shipment!.id, false)).rejects.toThrow('unreachable');
    expect((await shipmentsOf(order.id))[0]).toMatchObject({ status: 'PENDING_BOOKING' });
    expect(await booking.book(shipment!.id, true)).toBe('BOOKING_FAILED');
    expect((await shipmentsOf(order.id))[0]).toMatchObject({
      bookingAttempts: 2,
      lastBookingError: 'The courier could not be reached',
    });
  });

  describe('a failed booking', () => {
    it('leaves the order in PACKING, is on the list, and works when ADMIN tries again', async () => {
      const { order, shipment } = await failed();
      expect(shipment).toMatchObject({
        status: 'BOOKING_FAILED',
        lastBookingError: 'Phone number is not valid',
        trackingNumber: null,
      });
      expect((await adminOrder(admin, order.id)).status).toBe(OrderStatus.PACKING);
      const list = await admin.get('/admin/shipments?bookingFailed=true').expect(200);
      expect((list.body.data as ShipmentDto[]).map((s) => s.id)).toContain(shipment.id);
      const counts = await admin.get('/admin/orders/queue-counts').expect(200);
      expect(counts.body.data.bookingFailed).toBeGreaterThanOrEqual(1);

      // ADMIN corrects the order first: the next try uses it.
      const { version } = await adminOrder(admin, order.id);
      await admin
        .patch(`/admin/orders/${order.id}`, {
          version,
          reason: 'Right name',
          recipient: { fullName: 'Bilal Malik' },
          shippingFee: 0,
        })
        .expect(200);
      const path = `/admin/shipments/${shipment.id}/retry-booking`;
      await warehouse.packer.session.post(path, {}).expect(403);
      const retried = await admin.post(path, {}).expect(202);
      expect(retried.body.data).toMatchObject({
        status: 'PENDING_BOOKING',
        lastBookingError: null,
      });
      expect(codeOf(await admin.post(path, {}))).toBe(ErrorCode.INVALID_STATUS_TRANSITION);
      await warehouse.runBooking(order.id);

      const [booked] = await shipmentsOf(order.id);
      const { amounts } = await adminOrder(admin, order.id);
      expect(booked).toMatchObject({
        id: shipment.id,
        status: 'BOOKED',
        codAmount: amounts.amountToCollect,
      });
      expect(mockCourier(app).booked.get(booked!.trackingNumber!)!.recipient.name).toBe(
        'Bilal Malik',
      );
      await warehouse.ready(warehouse.packer, order.id);
    });

    it('takes corrected parcels from the packer', async () => {
      const { order, shipment } = await failed('Too heavy');
      const lighter = { ...PARCEL, weightGrams: 500 };
      const asked = await warehouse.pack(warehouse.packer, order.id, [lighter, lighter]);
      expect(asked.shipment).toMatchObject({
        id: shipment.id,
        status: 'PENDING_BOOKING',
        packages: [lighter, lighter],
      });
      await warehouse.runBooking(order.id);
      await warehouse.ready(warehouse.packer, order.id);
    });

    it('refuses a courier that does not deliver there', async () => {
      const { shipment } = await failed();
      const [{ id: tcs }] = (await db.query(`SELECT id FROM couriers WHERE code = 'TCS'`)) as [
        { id: string },
      ];
      const res = await admin.post(`/admin/shipments/${shipment.id}/retry-booking`, {
        courierId: tcs,
      });
      expect(codeOf(res)).toBe(ErrorCode.COURIER_UNAVAILABLE);
    });

    it('goes away with a changed item or a cancelled order', async () => {
      const { order, shipment } = await failed();
      const { version, lines } = await adminOrder(admin, order.id);
      await admin
        .patch(`/admin/orders/${order.id}`, {
          version,
          reason: 'Fewer',
          lines: [{ itemId: lines[0]!.id, quantity: 1 }],
        })
        .expect(200);
      expect(await shipmentsOf(order.id)).toMatchObject([{ id: shipment.id, status: 'CANCELLED' }]);
      expect((await tasksOf(admin, order.id)).at(-1)).toBe('PICK WAITING');
    });

    it('fails when the city was closed for the courier since', async () => {
      const order = await packing();
      const { address } = await adminOrder(admin, order.id);
      await warehouse.pack(warehouse.packer, order.id);
      const coverage = `/admin/couriers/${mock}/coverage/${address.cityId}`;
      await admin.put(coverage, { override: 'BLOCK', reason: 'Strike' }).expect(200);
      try {
        await warehouse.runBooking(order.id);
        expect((await shipmentsOf(order.id))[0]).toMatchObject({ status: 'BOOKING_FAILED' });
      } finally {
        await admin.put(coverage, { override: null }).expect(200);
      }
    });
  });

  describe('cancelling a booking', () => {
    const booked = async (status: OrderStatus = OrderStatus.READY_FOR_COURIER) => {
      const order = await packing();
      await warehouse.pack(warehouse.packer, order.id);
      await warehouse.runBooking(order.id);
      if (status === OrderStatus.READY_FOR_COURIER) {
        await warehouse.ready(warehouse.packer, order.id);
      }
      return { order, shipment: (await shipmentsOf(order.id))[0]! };
    };

    it('asks the courier, and sends the parcel back to its packer', async () => {
      const { order, shipment } = await booked();
      const path = `/admin/shipments/${shipment.id}/cancel`;
      await admin.post(path, {}).expect(400);
      mockCourier(app).rejects = 'Already collected';
      const refused = await admin.post(path, { note: 'Wrong courier' }).expect(409);
      expect(codeOf(refused)).toBe(ErrorCode.COURIER_REQUEST_FAILED);
      mockCourier(app).rejects = null;

      const res = await admin.post(path, { note: 'Wrong courier' }).expect(200);
      expect(res.body.data).toMatchObject({ status: 'CANCELLED', cancelReason: 'Wrong courier' });
      expect(mockCourier(app).cancelled).toContain(shipment.trackingNumber);
      expect((await adminOrder(admin, order.id)).status).toBe(OrderStatus.PACKING);
      expect((await tasksOf(admin, order.id)).at(-1)).toBe('PACK CLAIMED');
      expect(codeOf(await admin.post(path, { note: 'Again' }))).toBe(
        ErrorCode.INVALID_STATUS_TRANSITION,
      );
      await warehouse.pack(warehouse.packer, order.id);
      await warehouse.runBooking(order.id);
      await warehouse.ready(warehouse.packer, order.id);
    });

    it('happens before the order is cancelled; staff can insist when the courier refuses', async () => {
      const { order, shipment } = await booked();
      const { version } = await adminOrder(admin, order.id);
      const cancel = (body: object = {}) =>
        admin.post(`/admin/orders/${order.id}/cancel`, {
          version,
          reasonCode: 'CUSTOMER_REQUEST',
          ...body,
        });
      mockCourier(app).unreachable = true;
      expect(codeOf(await cancel())).toBe(ErrorCode.COURIER_REQUEST_FAILED);
      expect((await adminOrder(admin, order.id)).status).toBe(OrderStatus.READY_FOR_COURIER);
      expect((await cancel({ force: true })).status).toBe(400);
      expect((await cancel({ force: true, note: 'Called them' })).status).toBe(200);
      expect((await adminOrder(admin, order.id)).status).toBe(OrderStatus.CANCELLED);
      expect((await shipmentsOf(order.id))[0]).toMatchObject({
        id: shipment.id,
        status: 'CANCELLED',
        hasLabel: false,
      });
    });

    it('cancels the booking with the order', async () => {
      const { order, shipment } = await booked(OrderStatus.PACKING);
      const { version } = await adminOrder(admin, order.id);
      await admin
        .post(`/admin/orders/${order.id}/cancel`, { version, reasonCode: 'CUSTOMER_REQUEST' })
        .expect(200);
      expect(mockCourier(app).cancelled).toContain(shipment.trackingNumber);
      expect((await tasksOf(admin, order.id)).at(-1)).toBe('PACK CANCELLED');
    });

    it('shows the label to its packer and to ADMIN, not to another packer', async () => {
      const { order, shipment } = await booked();
      const path = `/admin/shipments/${shipment.id}`;
      const res = await warehouse.packer.session
        .get(`${path}/label`)
        .buffer(true)
        .parse((stream, done) => {
          const chunks: Buffer[] = [];
          stream.on('data', (chunk: Buffer) => chunks.push(chunk));
          stream.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toMatch(/^inline; filename="label-MCK\w+\.pdf"$/);
      expect(res.headers['cache-control']).toContain('no-store');
      expect((res.body as Buffer).toString('latin1')).toMatch(/^%PDF-1\.4[\s\S]*%%EOF\n$/);
      await admin.get(`${path}/label`).expect(200);

      const other = await warehouse.hire(SystemRole.PACKER);
      await other.session.get(path).expect(404);
      await other.session.get(`${path}/label`).expect(404);
      const list = dataOf<ShipmentDto[]>(await other.session.get('/admin/shipments').expect(200));
      expect(list).toEqual([]);
      await warehouse.picker.session.get(path).expect(403);

      // Given the order, they see it.
      const { version } = await adminOrder(admin, order.id);
      await admin
        .patch(`/admin/orders/${order.id}`, {
          version,
          reason: 'New name',
          recipient: { fullName: 'Bilal Malik' },
        })
        .expect(200);
      const task = await warehouse.taskId(order.id);
      await admin
        .post(`/admin/fulfillment/tasks/${task}/assign`, { staffUserId: other.id })
        .expect(200);
      await other.session.get(path).expect(200);
    });
  });
});
