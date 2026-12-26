import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  CourierCode,
  ErrorCode,
  MessageEvent,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RiskSignal,
  Serviceability,
  SystemRole,
} from '@storeapp/shared';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import { type CourierOptionDto } from '../src/modules/couriers/dto/courier.dto';
import {
  type AdminOrderSummaryDto,
  type AdminTimelineEntryDto,
} from '../src/modules/orders/dto/admin-order.dto';
import {
  adminOrder,
  courierIdOf,
  forceStatus,
  mockCourier,
  placeOrder,
  syncMockCourier,
} from './support/admin-orders';
import { createPublishedProduct, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { lastMessage } from './support/customers';
import { cityId, stockOf } from './support/orders';
import { auditEntries, createRole, createStaff, signIn, type StaffSession } from './support/staff';

describe('Order administration (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let admin: StaffSession;
  let mock: string;
  let variantId: string;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    redis = app.get<Redis>(REDIS);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    ({ variantId } = await createPublishedProduct(db, admin, { stock: 500, price: 100_000 }));
    mock = await syncMockCourier(app);
  });
  beforeEach(async () => {
    const keys = [...(await redis.keys('contact:*')), ...(await redis.keys('track:resend:*'))];
    if (keys.length) await redis.del(keys);
  });
  afterAll(() => app.close());

  const place = (options: Parameters<typeof placeOrder>[2] = {}) =>
    placeOrder(app, variantId, options);
  const staffWith = async (...permissions: string[]) => {
    const code = unique('ROLE_').toUpperCase();
    await createRole(db, code, permissions);
    return signIn(app, (await createStaff(db, { roles: [code] })).email);
  };
  const search = async (body: object) =>
    (await admin.post('/admin/orders/search', body).expect(200)).body as {
      data: AdminOrderSummaryDto[];
      meta: { total: number };
    };
  const confirm = async (id: string, body: object = {}, as = admin) => {
    const { version } = await adminOrder(admin, id);
    return as.post(`/admin/orders/${id}/confirm`, { courierId: mock, version, ...body });
  };
  const flag = (id: string) =>
    db.query(`UPDATE orders SET requires_manual_review = true WHERE id = $1`, [id]);

  describe('the list', () => {
    it('finds orders by number, phone, name and status, the newest first', async () => {
      const first = await place();
      const second = await place();
      const byNumber = await search({ q: second.orderNumber.toLowerCase() });
      expect(byNumber.data.map((o) => o.id)).toEqual([second.id]);
      expect(byNumber.data[0]).toMatchObject({
        status: OrderStatus.PENDING_CONFIRMATION,
        paymentMethod: PaymentMethod.COD,
        itemCount: 2,
        cityEn: 'Lahore',
        courier: null,
      });
      const local = `0${first.shopper.phone.slice(3)}`;
      expect((await search({ q: local })).data.map((o) => o.id)).toEqual([first.id]);
      const recent = await search({ statuses: [OrderStatus.PENDING_CONFIRMATION], pageSize: 2 });
      expect(recent.data.map((o) => o.id)).toEqual([second.id, first.id]);
      expect((await search({ q: 'Ayesha', pageSize: 100 })).data.map((o) => o.id)).toEqual(
        expect.arrayContaining([first.id, second.id]),
      );
    });

    it('filters by review, courier, city and day', async () => {
      const flagged = await place();
      await flag(flagged.id);
      expect((await search({ flagged: true, pageSize: 100 })).data.map((o) => o.id)).toContain(
        flagged.id,
      );
      const confirmed = await place();
      await confirm(confirmed.id).then((res) => expect(res.status).toBe(200));
      const byCourier = await search({ courierId: mock, pageSize: 100 });
      expect(byCourier.data.map((o) => o.id)).toContain(confirmed.id);
      expect(byCourier.data.find((o) => o.id === confirmed.id)!.courier).toMatchObject({
        code: CourierCode.MOCK,
      });
      const karachi = await cityId(app, 'Karachi');
      expect((await search({ cityId: karachi, q: confirmed.orderNumber })).data).toEqual([]);
      expect((await search({ from: '2000-01-01', to: '2000-01-31' })).meta.total).toBe(0);
      await admin.post('/admin/orders/search', { from: '31/12/2026' }).expect(400);
      await admin.post('/admin/orders/search', { statuses: ['LOST_AT_SEA'] }).expect(400);
      await admin.post('/admin/orders/search', { q: 'ab' }).expect(400);
    });

    it('counts the queues', async () => {
      const before = (await admin.get('/admin/orders/queue-counts').expect(200)).body.data;
      const order = await place();
      await flag(order.id);
      const after = (await admin.get('/admin/orders/queue-counts').expect(200)).body.data;
      expect(after.toConfirm).toBe(before.toConfirm + 1);
      expect(after.flagged).toBe(before.flagged + 1);
    });

    it('needs orders.view; the detail shows the customer and the phone history', async () => {
      const nobody = await staffWith('catalog.view');
      const order = await place();
      await nobody.post('/admin/orders/search', {}).expect(403);
      await nobody.get(`/admin/orders/${order.id}`).expect(403);
      await nobody.get(`/admin/orders/${order.id}/timeline`).expect(403);
      await nobody.get('/admin/orders/queue-counts').expect(403);

      const detail = await adminOrder(admin, order.id);
      expect(detail).toMatchObject({
        orderNumber: order.orderNumber,
        contact: { phoneE164: order.shopper.phone, name: 'Ayesha Khan' },
        address: { cityEn: 'Lahore', addressLine1: 'House 12, Street 4, Gulberg III' },
        amounts: { subtotal: 200_000, amountToCollect: expect.any(Number), refundDue: 0 },
        risk: { requiresManualReview: false, phone: { codOrders: 1, unreachable: 0 } },
        lines: [{ quantity: 2, unitPrice: 100_000 }],
        trackingUrl: expect.stringMatching(/\/en\/track\/.+/),
      });
      await admin.get('/admin/orders/00000000-0000-7000-8000-000000000000').expect(404);
    });
  });

  describe('confirming', () => {
    it('confirms with a courier that serves the city, and records who did it', async () => {
      const order = await place();
      const options = (await admin.get(`/admin/orders/${order.id}/courier-options`).expect(200))
        .body.data as CourierOptionDto[];
      expect(options.map((o) => [o.code, o.serviceability])).toEqual([
        [CourierCode.MOCK, Serviceability.SERVED],
        [CourierCode.POSTEX, Serviceability.UNAVAILABLE],
        [CourierCode.TCS, Serviceability.UNAVAILABLE],
      ]);
      const res = await confirm(order.id, { note: 'Called, all fine' });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        status: OrderStatus.CONFIRMED,
        courier: { id: mock, code: CourierCode.MOCK },
        confirmedBy: expect.any(String),
        confirmedAt: expect.any(String),
      });
      const timeline = (await admin.get(`/admin/orders/${order.id}/timeline`).expect(200)).body
        .data as AdminTimelineEntryDto[];
      expect(timeline.at(-1)).toMatchObject({
        kind: 'STATUS',
        status: { event: 'CONFIRM', to: 'CONFIRMED', actorType: 'STAFF', note: 'Called, all fine' },
      });
      expect(timeline[0]).toMatchObject({ kind: 'STATUS', status: { event: 'PLACE' } });
      // Not twice.
      const again = await confirm(order.id);
      expect(again.body.error.code).toBe(ErrorCode.INVALID_STATUS_TRANSITION);
    });

    it('refuses a courier that does not serve the city, or is switched off', async () => {
      const order = await place();
      const lahore = await cityId(app, 'Lahore');
      await admin
        .put(`/admin/couriers/${mock}/coverage/${lahore}`, { override: 'BLOCK', reason: 'Test' })
        .expect(200);
      try {
        const blocked = await confirm(order.id);
        expect(blocked.status).toBe(409);
        expect(blocked.body.error).toMatchObject({
          code: ErrorCode.COURIER_NOT_SERVICEABLE,
          details: [{ field: 'courierId', serviceability: Serviceability.BLOCKED }],
        });
      } finally {
        await admin
          .put(`/admin/couriers/${mock}/coverage/${lahore}`, { override: null })
          .expect(200);
      }
      const postex = await courierIdOf(db, CourierCode.POSTEX);
      const off = await confirm(order.id, { courierId: postex });
      expect(off.body.error.code).toBe(ErrorCode.COURIER_UNAVAILABLE);
      const unknown = await confirm(order.id, {
        courierId: '00000000-0000-7000-8000-000000000000',
      });
      expect(unknown.status).toBe(400);
    });

    it('refuses cash on delivery where the courier does not collect it', async () => {
      const order = await place();
      mockCourier(app).cities = [{ code: 'L', name: 'Lahore', codAvailable: false }];
      await syncMockCourier(app);
      try {
        const res = await confirm(order.id);
        expect(res.body.error).toMatchObject({
          code: ErrorCode.COURIER_NOT_SERVICEABLE,
          details: [{ serviceability: Serviceability.COD_NOT_AVAILABLE }],
        });
      } finally {
        mockCourier(app).cities = null;
        await syncMockCourier(app);
      }
    });

    it('needs orders.confirm_flagged and a note for an order that needs a review', async () => {
      const order = await place();
      await flag(order.id);
      const plain = await staffWith('orders.view', 'orders.confirm');
      const denied = await confirm(order.id, { note: 'ok' }, plain);
      expect(denied.status).toBe(403);
      const noNote = await confirm(order.id);
      expect(noNote.status).toBe(400);
      expect(noNote.body.error.details[0].field).toBe('note');
      expect((await confirm(order.id, { note: 'Spoke to her' })).status).toBe(200);
    });

    it('refuses cash on delivery for a phone that was blocked since', async () => {
      const order = await place();
      await admin
        .put('/admin/risk/phones', {
          phone: order.shopper.phone,
          status: 'BLOCKED',
          reason: 'Refused',
        })
        .expect(200);
      const res = await confirm(order.id);
      expect(res.body.error.code).toBe(ErrorCode.COD_NOT_AVAILABLE);
    });

    it('refuses a stale version and staff without orders.confirm', async () => {
      const order = await place();
      const { version } = await adminOrder(admin, order.id);
      const res = await admin
        .post(`/admin/orders/${order.id}/confirm`, { courierId: mock, version: version + 1 })
        .expect(409);
      expect(res.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
      const viewer = await staffWith('orders.view');
      expect((await confirm(order.id, {}, viewer)).status).toBe(403);
      await viewer.get(`/admin/orders/${order.id}/courier-options`).expect(403);
    });

    it('is offered online and paid orders too, once they are paid', async () => {
      const order = await place({ method: PaymentMethod.ONLINE });
      const detail = await adminOrder(admin, order.id);
      expect(detail).toMatchObject({
        status: OrderStatus.PENDING_CONFIRMATION,
        paymentStatus: PaymentStatus.PAID,
        amounts: { amountToCollect: 0 },
      });
      expect((await confirm(order.id)).status).toBe(200);
    });
  });

  describe('cancelling', () => {
    it('cancels with a reason, puts the stock back and tells the customer', async () => {
      const order = await place({ quantity: 3 });
      const stock = await stockOf(db, variantId);
      const { version } = await adminOrder(admin, order.id);
      const noNote = await admin
        .post(`/admin/orders/${order.id}/cancel`, { reasonCode: 'OTHER', version })
        .expect(400);
      expect(noNote.body.error.details[0].field).toBe('note');
      const res = await admin
        .post(`/admin/orders/${order.id}/cancel`, { reasonCode: 'CUSTOMER_UNREACHABLE', version })
        .expect(200);
      expect(res.body.data).toMatchObject({
        status: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.VOIDED,
        cancellation: { byType: 'STAFF', reasonCode: 'CUSTOMER_UNREACHABLE' },
      });
      expect(await stockOf(db, variantId)).toBe(stock + 3);
      expect((await lastMessage(app, order.shopper.phone))!.event).toBe(
        MessageEvent.ORDER_CANCELLED,
      );
    });

    it('cannot cancel after the handover, nor without orders.cancel', async () => {
      const order = await place();
      const viewer = await staffWith('orders.view');
      const { version } = await adminOrder(admin, order.id);
      await viewer
        .post(`/admin/orders/${order.id}/cancel`, { reasonCode: 'DUPLICATE_ORDER', version })
        .expect(403);
      await forceStatus(db, order.id, OrderStatus.HANDED_TO_COURIER);
      const late = await admin
        .post(`/admin/orders/${order.id}/cancel`, { reasonCode: 'DUPLICATE_ORDER', version })
        .expect(409);
      expect(late.body.error.code).toBe(ErrorCode.INVALID_STATUS_TRANSITION);
    });

    it('keeps a paid order PAID: its money goes back with the refund', async () => {
      const order = await place({ method: PaymentMethod.ONLINE });
      const { version } = await adminOrder(admin, order.id);
      const res = await admin
        .post(`/admin/orders/${order.id}/cancel`, { reasonCode: 'OUT_OF_STOCK', version })
        .expect(200);
      expect(res.body.data).toMatchObject({
        status: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.PAID,
        amounts: { refundDue: res.body.data.amounts.paidTotal },
      });
    });
  });

  describe('holds', () => {
    it('holds a confirmed order with why, and releases it back to CONFIRMED', async () => {
      const order = await place();
      expect((await confirm(order.id)).status).toBe(200);
      let { version } = await adminOrder(admin, order.id);
      await admin.post(`/admin/orders/${order.id}/hold`, { version }).expect(400);
      const held = await admin
        .post(`/admin/orders/${order.id}/hold`, { note: 'Customer travelling', version })
        .expect(200);
      expect(held.body.data).toMatchObject({
        status: OrderStatus.ON_HOLD,
        heldFromStatus: OrderStatus.CONFIRMED,
      });
      ({ version } = held.body.data);
      const released = await admin
        .post(`/admin/orders/${order.id}/release-hold`, { version })
        .expect(200);
      expect(released.body.data).toMatchObject({
        status: OrderStatus.CONFIRMED,
        heldFromStatus: null,
      });
    });

    it('cannot hold an order before it is confirmed, nor without orders.hold', async () => {
      const order = await place();
      const { version } = await adminOrder(admin, order.id);
      const early = await admin
        .post(`/admin/orders/${order.id}/hold`, { note: 'Wait', version })
        .expect(409);
      expect(early.body.error.code).toBe(ErrorCode.INVALID_STATUS_TRANSITION);
      const viewer = await staffWith('orders.view');
      await viewer.post(`/admin/orders/${order.id}/hold`, { note: 'Wait', version }).expect(403);
    });
  });

  describe('notes and calls', () => {
    it('keeps notes, the latest first, and counts a call nobody answered as a risk', async () => {
      const order = await place();
      const url = `/admin/orders/${order.id}/notes`;
      await admin.post(url, { kind: 'NOTE' }).expect(400);
      await admin.post(url, { kind: 'NOTE', body: 'Wants delivery after 5 pm' }).expect(201);
      const call = await admin.post(url, { kind: 'CALL_UNREACHABLE' }).expect(201);
      expect(call.body.data).toMatchObject({
        kind: 'CALL_UNREACHABLE',
        body: null,
        by: expect.any(String),
      });
      await admin.post(url, { kind: 'CALL_UNREACHABLE', body: 'Again' }).expect(201);

      const detail = await adminOrder(admin, order.id);
      expect(detail.notes.map((n) => n.kind)).toEqual([
        'CALL_UNREACHABLE',
        'CALL_UNREACHABLE',
        'NOTE',
      ]);
      // Signalled once, counted for every call.
      expect(detail.risk.signals.filter((s) => s === RiskSignal.UNREACHABLE)).toHaveLength(1);
      expect(detail.risk.score).toBeGreaterThanOrEqual(30);
      expect(detail.risk.phone).toMatchObject({ unreachable: 2 });
      const timeline = (await admin.get(`/admin/orders/${order.id}/timeline`).expect(200)).body
        .data as AdminTimelineEntryDto[];
      expect(timeline.filter((e) => e.kind === 'NOTE')).toHaveLength(3);
    });

    it('asks for a review when the call is one signal too many', async () => {
      const order = await place();
      await db.query(
        `UPDATE orders SET risk_signals = '["WEAK_ADDRESS"]', risk_score = 20 WHERE id = $1`,
        [order.id],
      );
      await admin.post(`/admin/orders/${order.id}/notes`, { kind: 'CALL_UNREACHABLE' }).expect(201);
      expect((await adminOrder(admin, order.id)).risk).toMatchObject({
        score: 50,
        requiresManualReview: true,
      });
    });

    it('is not append-able by staff without orders.view, and never changed afterwards', async () => {
      const order = await place();
      const nobody = await staffWith('catalog.view');
      await nobody.post(`/admin/orders/${order.id}/notes`, { kind: 'NOTE', body: 'x' }).expect(403);
      await admin.post(`/admin/orders/${order.id}/notes`, { kind: 'NOTE', body: 'x' }).expect(201);
      await expect(
        db.query(`UPDATE order_notes SET body = 'y' WHERE order_id = $1`, [order.id]),
      ).rejects.toThrow();
    });
  });

  describe('the tracking link', () => {
    it('texts it again, at most once a minute', async () => {
      const order = await place();
      await admin.post(`/admin/orders/${order.id}/resend-tracking`).expect(202);
      const message = (await lastMessage(app, order.shopper.phone))!;
      expect(message).toMatchObject({
        event: MessageEvent.ORDER_TRACKING_LINK,
        values: { orderNumber: order.orderNumber, link: expect.stringContaining('/track/') },
      });
      const again = await admin.post(`/admin/orders/${order.id}/resend-tracking`).expect(429);
      expect(again.body.error).toMatchObject({
        code: ErrorCode.RATE_LIMITED,
        details: [{ field: 'retryAfterSeconds' }],
      });
      const viewer = await staffWith('orders.view');
      await viewer.post(`/admin/orders/${order.id}/resend-tracking`).expect(403);
    });
  });

  it('audits confirmation as a status change and as an order update', async () => {
    const order = await place();
    expect((await confirm(order.id)).status).toBe(200);
    expect(await auditEntries(db, 'order.status_change', order.id)).not.toHaveLength(0);
    const [update] = await auditEntries(db, 'order.update', order.id);
    expect(update).toBeDefined();
  });
});
