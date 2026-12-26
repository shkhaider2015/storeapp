import { getQueueToken } from '@nestjs/bullmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  CancelReason,
  CustomerOrderStatus,
  ErrorCode,
  PaymentFailure,
  PaymentMethod,
  PaymentRules,
  PaymentStatus,
  SystemRole,
} from '@storeapp/shared';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { QueueName } from '../src/core/queues/queue-names';
import { REDIS } from '../src/core/redis/redis.module';
import { OrderExpiryService } from '../src/modules/orders/services/order-expiry.service';
import {
  type PaymentWebhookJob,
  PaymentWebhooksService,
} from '../src/modules/orders/services/payment-webhooks.service';
import {
  MOCK_SIGNATURE_HEADER,
  type MockPaymentProvider,
} from '../src/modules/payments/providers/mock/mock-payment.provider';
import { type GatewayStatus } from '../src/modules/payments/providers/payment-provider.interface';
import { createPublishedCategory, createPublishedProduct, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { lastMessage } from './support/customers';
import { endWindow, mockGateway, providerPaymentId, Shopper, stockOf } from './support/orders';
import { API, createStaff, signIn, type StaffSession } from './support/staff';

const { COD, ONLINE } = PaymentMethod;
type Product = Awaited<ReturnType<typeof createPublishedProduct>>;

describe('Order payments (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let admin: StaffSession;
  let gateway: MockPaymentProvider;
  let expiry: OrderExpiryService;
  let webhooks: PaymentWebhooksService;
  let category: string;
  let shirt: Product;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    redis = app.get<Redis>(REDIS);
    gateway = mockGateway(app);
    expiry = app.get(OrderExpiryService);
    webhooks = app.get(PaymentWebhooksService);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    category = await createPublishedCategory(admin);
    shirt = await product();
    // Settings outlive a run (the browser tests change them): set what the amounts below assume.
    await settings({ defaultShippingFee: 25_000, freeShippingThreshold: null, codFee: 0 });
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    gateway.unreachable = false;
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
  });

  const product = (stock = 100) =>
    createPublishedProduct(db, admin, { categoryId: category, price: 200_000, stock });
  const codeOf = (res: request.Response) => (res.body as { error: { code: string } }).error.code;
  const settings = async (patch: object) => {
    const { version } = (await admin.get('/admin/settings').expect(200)).body.data as {
      version: number;
    };
    await admin.patch('/admin/settings/operational', { version, ...patch }).expect(200);
  };

  /** A guest with an unpaid online order. */
  const unpaid = async (variantId = shirt.variantId, couponCode?: string) => {
    const shopper = await (await new Shopper(app).add(variantId)).prove();
    if (couponCode) await shopper.coupon(couponCode);
    const { order, payment } = await shopper.place(ONLINE);
    const { orderNumber } = order;
    return {
      shopper,
      orderNumber,
      order,
      redirectUrl: payment!.redirectUrl,
      path: `/store/orders/${orderNumber}`,
      /** The customer finishes on the payment page; nobody tells us. */
      finish: async (status: GatewayStatus, amount?: number) =>
        gateway.finish(await providerPaymentId(db, orderNumber), status, amount),
      /** The browser is back. Waits out the pause between two questions. */
      check: async () => {
        await redis.del(await redis.keys('pay:check:*').then((keys) => ['-', ...keys]));
        return (await shopper.post(`/store/orders/${orderNumber}/payments/verify`).expect(200)).body
          .data as typeof order;
      },
    };
  };
  const attempts = (orderNumber: string) =>
    db.query(
      `SELECT p.attempt_no AS no, p.status, p.failure_code AS failure FROM payments p
         JOIN orders o ON o.id = p.order_id WHERE o.order_number = $1 ORDER BY p.attempt_no`,
      [orderNumber],
    ) as Promise<{ no: number; status: string; failure: string | null }[]>;
  const row = async (orderNumber: string) => {
    const [order] = (await db.query(
      `SELECT status, payment_status, payment_method, total::int, paid_total::int, cod_fee::int,
              requires_manual_review, cancel_reason_code, reservation_expires_at, id
         FROM orders WHERE order_number = $1`,
      [orderNumber],
    )) as Record<string, unknown>[];
    return order!;
  };
  const deliver = (body: string, signature: string, provider = 'mock') =>
    request(app.getHttpServer())
      .post(`${API}/webhooks/payments/${provider}`)
      .set('Content-Type', 'application/json')
      .set(MOCK_SIGNATURE_HEADER, signature)
      .send(body);
  const webhookJobs = async (eventId: string) =>
    (
      await app
        .get<Queue<PaymentWebhookJob>>(getQueueToken(QueueName.PAYMENTS))
        .getJobs(['waiting', 'delayed'])
    ).filter((job) => job?.data?.event?.eventId === eventId);

  describe('paying', () => {
    it('opens a payment page and holds the stock for the payment window', async () => {
      const item = await product(3);
      const { order, orderNumber, redirectUrl } = await unpaid(item.variantId);
      expect(redirectUrl).toMatch(/\/api\/v1\/mock-gateway\/mock_/);
      expect(order).toMatchObject({
        status: CustomerOrderStatus.AWAITING_PAYMENT,
        paymentStatus: PaymentStatus.UNPAID,
        lastAttempt: 'PENDING',
        canPay: true,
        canSwitchToCod: true,
        canCancel: true,
      });
      const left = new Date(order.payUntil!).getTime() - Date.now();
      expect(left).toBeGreaterThan(29 * 60_000);
      expect(left).toBeLessThanOrEqual(30 * 60_000);
      expect(await stockOf(db, item.variantId)).toBe(2);
      const { id } = await row(orderNumber);
      expect(JSON.parse((await redis.get(`resv:order:${id as string}`))!)).toEqual({
        [item.variantId]: 1,
      });
      const queue = app.get<Queue>(getQueueToken(QueueName.RESERVATIONS));
      expect(await (await queue.getJob(`expire-${id as string}`))!.isDelayed()).toBe(true);
    });

    it('counts once the gateway confirms it, whoever asks first', async () => {
      const { shopper, orderNumber, finish, check } = await unpaid();
      expect((await check()).status).toBe(CustomerOrderStatus.AWAITING_PAYMENT);
      expect(await lastMessage(app, shopper.phone)).toMatchObject({ event: 'OTP' });
      await finish('SUCCEEDED');
      expect(await check()).toMatchObject({
        status: CustomerOrderStatus.PLACED,
        paymentStatus: PaymentStatus.PAID,
        lastAttempt: 'SUCCEEDED',
        payUntil: null,
        canPay: false,
        canSwitchToCod: false,
        timeline: [
          { status: CustomerOrderStatus.AWAITING_PAYMENT },
          { status: CustomerOrderStatus.PLACED },
        ],
      });
      expect(await row(orderNumber)).toMatchObject({ paid_total: 200_000 + 25_000 });
      expect(await lastMessage(app, shopper.phone)).toMatchObject({ event: 'ORDER_CONFIRMATION' });
      const { id } = await row(orderNumber);
      expect(await redis.exists(`resv:order:${id as string}`)).toBe(0);

      const calls = (await db.query(
        `SELECT operation, direction FROM payment_transactions WHERE order_id = $1 ORDER BY id`,
        [id],
      )) as { operation: string }[];
      expect(calls.map((call) => call.operation)).toEqual(['INITIATE', 'VERIFY', 'VERIFY']);
    });

    it('asks the gateway at most once in a few seconds', async () => {
      const { shopper, path, finish } = await unpaid();
      await shopper.post(`${path}/payments/verify`).expect(200);
      await finish('SUCCEEDED');
      const soon = await shopper.post(`${path}/payments/verify`).expect(200);
      expect(soon.body.data.paymentStatus).toBe(PaymentStatus.UNPAID);
      await new Promise((done) =>
        setTimeout(done, PaymentRules.CUSTOMER_VERIFY_SECONDS * 1000 + 100),
      );
      const later = await shopper.post(`${path}/payments/verify`).expect(200);
      expect(later.body.data.paymentStatus).toBe(PaymentStatus.PAID);
    });

    it('fails, and works at the second try within the same window', async () => {
      const { shopper, path, orderNumber, order, finish, check } = await unpaid();
      await finish('FAILED');
      expect(await check()).toMatchObject({
        status: CustomerOrderStatus.AWAITING_PAYMENT,
        paymentStatus: PaymentStatus.FAILED,
        lastAttempt: 'FAILED',
        canPay: true,
      });
      await shopper.post(`${path}/payments`).expect(200);
      await finish('SUCCEEDED');
      expect(await check()).toMatchObject({ paymentStatus: PaymentStatus.PAID });
      expect(await attempts(orderNumber)).toEqual([
        { no: 1, status: 'FAILED', failure: 'card_declined' },
        { no: 2, status: 'SUCCEEDED', failure: null },
      ]);
      expect((await row(orderNumber)).reservation_expires_at).toEqual(new Date(order.payUntil!));
      expect(codeOf(await shopper.post(`${path}/payments`).expect(409))).toBe(
        ErrorCode.ORDER_ALREADY_PAID,
      );
    });

    it('notices at a retry that the order is paid already', async () => {
      const { shopper, path, orderNumber, finish } = await unpaid();
      await finish('SUCCEEDED');
      expect(codeOf(await shopper.post(`${path}/payments`).expect(409))).toBe(
        ErrorCode.ORDER_ALREADY_PAID,
      );
      expect(await attempts(orderNumber)).toHaveLength(1);
      expect((await shopper.view(orderNumber)).paymentStatus).toBe(PaymentStatus.PAID);
    });

    it('is refused for another amount, and a person has to look', async () => {
      const { orderNumber, finish, check } = await unpaid();
      await finish('SUCCEEDED', 100);
      expect(await check()).toMatchObject({ paymentStatus: PaymentStatus.FAILED });
      expect(await attempts(orderNumber)).toEqual([
        { no: 1, status: 'FAILED', failure: PaymentFailure.AMOUNT_MISMATCH },
      ]);
    });

    it('twice is flagged for a refund', async () => {
      const { shopper, path, orderNumber, finish, check } = await unpaid();
      const first = await providerPaymentId(db, orderNumber);
      await shopper.post(`${path}/payments`).expect(200);
      await finish('SUCCEEDED');
      await check();
      await gateway.finish(first, 'SUCCEEDED');
      await event(first, 'SUCCEEDED');
      expect(await attempts(orderNumber)).toEqual([
        { no: 1, status: 'CANCELLED', failure: PaymentFailure.NEEDS_REFUND },
        { no: 2, status: 'SUCCEEDED', failure: null },
      ]);
    });
  });

  /** A webhook that arrives and is handled by the worker. */
  const event = async (id: string, status: GatewayStatus) => {
    const { body, signature } = gateway.webhook(id, status);
    await deliver(body, signature).expect(200);
    const { eventId } = JSON.parse(body) as { eventId: string };
    const [job] = await webhookJobs(eventId);
    await webhooks.process(job!.data);
    return eventId;
  };

  describe('webhooks', () => {
    it('need the right signature over the raw body, and a provider we use', async () => {
      const { orderNumber } = await unpaid();
      const { body, signature } = gateway.webhook(
        await providerPaymentId(db, orderNumber),
        'SUCCEEDED',
      );
      const wrong = await deliver(body, '0'.repeat(signature.length)).expect(403);
      expect(codeOf(wrong)).toBe(ErrorCode.WEBHOOK_SIGNATURE_INVALID);
      await deliver(` ${body}`, signature).expect(403);
      await deliver(body, signature, 'rapid').expect(404);
      await deliver(body, signature).expect(200);
    });

    it('are recorded and queued once', async () => {
      const { orderNumber } = await unpaid();
      const id = await providerPaymentId(db, orderNumber);
      const { body, signature } = gateway.webhook(id, 'SUCCEEDED');
      const { eventId } = JSON.parse(body) as { eventId: string };
      await Promise.all([1, 2, 3].map(() => deliver(body, signature).expect(200)));
      expect(await webhookJobs(eventId)).toHaveLength(1);
      const events = (await db.query(
        `SELECT source, status FROM webhook_events WHERE event_id = $1`,
        [eventId],
      )) as unknown[];
      expect(events).toEqual([{ source: 'PAYMENT:MOCK', status: 'RECEIVED' }]);
    });

    it('never pay an order by themselves: the gateway is asked', async () => {
      const { orderNumber, finish } = await unpaid();
      const id = await providerPaymentId(db, orderNumber);
      await event(id, 'SUCCEEDED'); // A lie: nothing was paid.
      expect(await row(orderNumber)).toMatchObject({ payment_status: PaymentStatus.UNPAID });
      await finish('SUCCEEDED');
      const eventId = await event(id, 'SUCCEEDED');
      expect(await row(orderNumber)).toMatchObject({
        payment_status: PaymentStatus.PAID,
        status: 'PENDING_CONFIRMATION',
      });
      const [handled] = (await db.query(`SELECT status FROM webhook_events WHERE event_id = $1`, [
        eventId,
      ])) as { status: string }[];
      expect(handled!.status).toBe('PROCESSED');
      await event(id, 'FAILED'); // Late and out of order.
      expect(await row(orderNumber)).toMatchObject({ payment_status: PaymentStatus.PAID });
    });

    it('about unknown payments are ignored', async () => {
      const eventId = await event('mock_unknown', 'SUCCEEDED');
      const [handled] = (await db.query(`SELECT status FROM webhook_events WHERE event_id = $1`, [
        eventId,
      ])) as { status: string }[];
      expect(handled!.status).toBe('IGNORED');
    });

    it('that never came are made up for by the job', async () => {
      const { orderNumber, finish } = await unpaid();
      await finish('SUCCEEDED');
      await webhooks.verifyPending();
      expect(await row(orderNumber)).toMatchObject({ payment_status: PaymentStatus.UNPAID });
      await db.query(
        `UPDATE payments SET initiated_at = now() - interval '11 minutes'
          WHERE provider_payment_id = $1`,
        [await providerPaymentId(db, orderNumber)],
      );
      await webhooks.verifyPending();
      expect(await row(orderNumber)).toMatchObject({ payment_status: PaymentStatus.PAID });
    });
  });

  describe('switching to cash on delivery', () => {
    it('adds the fee, keeps the stock and confirms the order', async () => {
      await settings({ codFee: 5_000 });
      const item = await product(3);
      const { shopper, path, orderNumber, order, finish, check } = await unpaid(item.variantId);
      await finish('FAILED');
      await check();
      expect(order.codTotal).toBe(230_000);
      const res = await shopper.post(`${path}/switch-to-cod`).expect(200);
      await settings({ codFee: 0 });
      expect(res.body.data).toMatchObject({
        status: CustomerOrderStatus.PLACED,
        paymentMethod: COD,
        paymentStatus: PaymentStatus.COD_PENDING,
        codFee: 5_000,
        total: 230_000,
        payUntil: null,
      });
      expect(await stockOf(db, item.variantId)).toBe(2);
      expect(await lastMessage(app, shopper.phone)).toMatchObject({
        event: 'ORDER_CONFIRMATION',
        values: { total: 'Rs 2,300' },
      });
      expect(codeOf(await shopper.post(`${path}/switch-to-cod`).expect(409))).toBe(
        ErrorCode.PAYMENT_WINDOW_CLOSED,
      );
      await expiry.expire((await row(orderNumber)).id as string);
      expect((await row(orderNumber)).status).toBe('PENDING_CONFIRMATION');
    });

    it('works while the gateway is down; money that comes later is flagged', async () => {
      const { shopper, path, orderNumber, finish } = await unpaid();
      const id = await providerPaymentId(db, orderNumber);
      gateway.unreachable = true;
      await shopper.post(`${path}/switch-to-cod`).expect(200);
      gateway.unreachable = false;
      await finish('SUCCEEDED');
      await event(id, 'SUCCEEDED');
      expect(await attempts(orderNumber)).toEqual([
        { no: 1, status: 'SUCCEEDED', failure: PaymentFailure.NEEDS_REFUND },
      ]);
      expect(await row(orderNumber)).toMatchObject({
        payment_status: PaymentStatus.COD_PENDING,
        paid_total: 0,
      });
    });

    it('checks the rules again', async () => {
      const { shopper, path, orderNumber } = await unpaid();
      await admin
        .put('/admin/risk/phones', { phone: shopper.phone, status: 'BLOCKED', reason: 'Refuses' })
        .expect(200);
      expect((await shopper.view(orderNumber)).canSwitchToCod).toBe(false);
      expect(codeOf(await shopper.post(`${path}/switch-to-cod`).expect(409))).toBe(
        ErrorCode.COD_NOT_AVAILABLE,
      );

      const code = unique('ONL').toUpperCase();
      await admin
        .post('/admin/coupons', {
          code,
          type: 'FIXED',
          value: 10_000,
          scope: 'ALL',
          paymentMethodRestriction: 'ONLINE',
        })
        .expect(201);
      const other = await unpaid(shirt.variantId, code);
      expect(other.order.canSwitchToCod).toBe(false);
      expect(codeOf(await other.shopper.post(`${other.path}/switch-to-cod`).expect(409))).toBe(
        ErrorCode.COUPON_PAYMENT_METHOD,
      );
    });
  });

  describe('cancelling', () => {
    it('gives the stock and the coupon back', async () => {
      const item = await product(3);
      const code = unique('CAN').toUpperCase();
      await admin
        .post('/admin/coupons', { code, type: 'FIXED', value: 10_000, scope: 'ALL' })
        .expect(201);
      const { shopper, path, orderNumber } = await unpaid(item.variantId, code);
      expect(await stockOf(db, item.variantId)).toBe(2);
      const res = await shopper
        .post(`${path}/cancel`, { reason: 'CHANGED_MIND', note: 'Sorry' })
        .expect(200);
      expect(res.body.data).toMatchObject({
        status: CustomerOrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.VOIDED,
        canCancel: false,
      });
      expect(await stockOf(db, item.variantId)).toBe(3);
      const [coupon] = (await db.query(`SELECT times_used FROM coupons WHERE code = $1`, [
        code,
      ])) as { times_used: number }[];
      expect(coupon!.times_used).toBe(0);
      expect(await attempts(orderNumber)).toMatchObject([{ status: 'CANCELLED' }]);
      expect(await lastMessage(app, shopper.phone)).toMatchObject({ event: 'ORDER_CANCELLED' });
      // Again is fine, and does nothing.
      await shopper.post(`${path}/cancel`, { reason: 'OTHER' }).expect(200);
      expect(await stockOf(db, item.variantId)).toBe(3);
      expect((await row(orderNumber)).cancel_reason_code).toBe('CHANGED_MIND');
    });

    it('of a paid order keeps it paid, for the refund', async () => {
      const { shopper, path, orderNumber, finish, check } = await unpaid();
      await finish('SUCCEEDED');
      await check();
      await shopper.post(`${path}/cancel`, { reason: 'CHANGED_MIND' }).expect(200);
      expect(await row(orderNumber)).toMatchObject({
        status: 'CANCELLED',
        payment_status: PaymentStatus.PAID,
        paid_total: 225_000,
      });
    });

    it('is over once we confirmed the order', async () => {
      const shopper = await (await new Shopper(app).add(shirt.variantId)).prove();
      const { order } = await shopper.place(COD);
      await db.query(`UPDATE orders SET status = 'CONFIRMED' WHERE order_number = $1`, [
        order.orderNumber,
      ]);
      const res = await shopper
        .post(`/store/orders/${order.orderNumber}/cancel`, { reason: 'CHANGED_MIND' })
        .expect(409);
      expect(codeOf(res)).toBe(ErrorCode.INVALID_STATUS_TRANSITION);
    });
  });

  describe('expiry', () => {
    it('cancels the order and restocks', async () => {
      const item = await product(3);
      const { shopper, path, orderNumber } = await unpaid(item.variantId);
      const { id } = await row(orderNumber);
      expect(await expiry.expire(id as string)).toBe(false); // Too early.
      await endWindow(db, orderNumber);
      expect(codeOf(await shopper.post(`${path}/payments`).expect(409))).toBe(
        ErrorCode.PAYMENT_WINDOW_CLOSED,
      );
      expect(await expiry.expire(id as string)).toBe(true);
      expect(await row(orderNumber)).toMatchObject({
        status: 'CANCELLED',
        payment_status: PaymentStatus.EXPIRED,
        cancel_reason_code: CancelReason.PAYMENT_WINDOW_EXPIRED,
      });
      expect(await stockOf(db, item.variantId)).toBe(3);
      expect(await attempts(orderNumber)).toMatchObject([{ status: 'EXPIRED' }]);
      expect(await expiry.expire(id as string)).toBe(false);
      expect(await stockOf(db, item.variantId)).toBe(3);
    });

    it('asks the gateway first: paid in the last second is paid', async () => {
      const { orderNumber, finish } = await unpaid();
      await finish('SUCCEEDED');
      expect(await expiry.expire(await endWindow(db, orderNumber))).toBe(false);
      expect(await row(orderNumber)).toMatchObject({
        status: 'PENDING_CONFIRMATION',
        payment_status: PaymentStatus.PAID,
      });
    });

    it('waits a while for a gateway that does not answer, but not for ever', async () => {
      const { orderNumber } = await unpaid();
      const id = await endWindow(db, orderNumber);
      gateway.unreachable = true;
      expect(await expiry.expire(id)).toBe(false);
      await db.query(
        `UPDATE orders SET reservation_expires_at = now() - make_interval(mins => $2) WHERE id = $1`,
        [id, PaymentRules.UNREACHABLE_GRACE_MINUTES + 1],
      );
      expect(await expiry.expire(id)).toBe(true);
    });

    it('is swept up when the job got lost', async () => {
      const { orderNumber } = await unpaid();
      await endWindow(db, orderNumber);
      expect(await expiry.sweep()).toBeGreaterThanOrEqual(1);
      expect((await row(orderNumber)).status).toBe('CANCELLED');
    });

    it('is undone by a payment that comes too late, if the items are still there', async () => {
      const item = await product(1);
      const { shopper, orderNumber, finish, check } = await unpaid(item.variantId);
      await expiry.expire(await endWindow(db, orderNumber));
      expect(await stockOf(db, item.variantId)).toBe(1);
      await finish('SUCCEEDED');
      expect(await check()).toMatchObject({
        status: CustomerOrderStatus.PLACED,
        paymentStatus: PaymentStatus.PAID,
      });
      expect(await stockOf(db, item.variantId)).toBe(0);
      expect(await row(orderNumber)).toMatchObject({
        requires_manual_review: true,
        cancel_reason_code: null,
        paid_total: 225_000,
      });
      expect(await lastMessage(app, shopper.phone)).toMatchObject({ event: 'ORDER_CONFIRMATION' });
    });

    it('stays when somebody else bought them: the money goes back', async () => {
      const item = await product(1);
      const { orderNumber, finish, check } = await unpaid(item.variantId);
      await expiry.expire(await endWindow(db, orderNumber));
      await (await (await new Shopper(app).add(item.variantId)).prove()).place(COD);
      await finish('SUCCEEDED');
      expect(await check()).toMatchObject({ status: CustomerOrderStatus.CANCELLED });
      expect(await row(orderNumber)).toMatchObject({
        payment_status: PaymentStatus.PAID,
        paid_total: 225_000,
      });
      expect(await attempts(orderNumber)).toEqual([
        { no: 1, status: 'SUCCEEDED', failure: PaymentFailure.NEEDS_REFUND },
      ]);
      expect(await stockOf(db, item.variantId)).toBe(0);
    });

    it('cancels cash on delivery that nobody confirmed, not paid orders', async () => {
      const item = await product(5);
      const shopper = await (await new Shopper(app).add(item.variantId)).prove();
      const { order } = await shopper.place(COD);
      const paid = await unpaid(item.variantId);
      await paid.finish('SUCCEEDED');
      await paid.check();
      await db.query(
        `UPDATE orders SET created_at = now() - interval '73 hours'
          WHERE order_number = ANY($1::text[])`,
        [[order.orderNumber, paid.orderNumber]],
      );
      await expiry.cancelUnconfirmed();
      expect(await row(order.orderNumber)).toMatchObject({
        status: 'CANCELLED',
        payment_status: PaymentStatus.VOIDED,
        cancel_reason_code: CancelReason.COD_NOT_CONFIRMED,
      });
      expect((await row(paid.orderNumber)).status).toBe('PENDING_CONFIRMATION');
      expect(await stockOf(db, item.variantId)).toBe(4);
    });
  });

  describe('the mock payment page', () => {
    const pathOf = (url: string) => new URL(url).pathname;

    it('shows the amount and sends the browser back to the shop', async () => {
      const { orderNumber, redirectUrl, check } = await unpaid();
      const http = request(app.getHttpServer());
      const page = await http.get(pathOf(redirectUrl)).expect(200);
      expect(page.text).toContain('PKR 2250.00');
      const back = await http.get(`${pathOf(redirectUrl)}/finish?result=pay`).expect(303);
      expect(back.headers.location).toMatch(
        new RegExp(`/en/checkout/return\\?order=${orderNumber}$`),
      );
      expect((await check()).paymentStatus).toBe(PaymentStatus.PAID);
      await http.get(`${pathOf(redirectUrl)}/finish?result=__proto__`).expect(404);
    });
  });
});
