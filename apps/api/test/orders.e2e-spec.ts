import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  CustomerOrderStatus,
  ErrorCode,
  OrderLimits,
  PaymentMethod,
  SystemRole,
} from '@storeapp/shared';
import type Redis from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import { type CustomerOrderDto } from '../src/modules/orders/dto/order.dto';
import { createPublishedProduct } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { registerByEmail, signInByPhone, uniquePhone } from './support/customers';
import { insertOrder, Shopper } from './support/orders';
import { API, createStaff, signIn, uniqueEmail } from './support/staff';

describe('Orders of customers (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let variantId: string;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    redis = app.get<Redis>(REDIS);
    const admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    ({ variantId } = await createPublishedProduct(db, admin, { stock: 100 }));
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    const keys = [...(await redis.keys('contact:*')), ...(await redis.keys('throttle:*'))];
    if (keys.length) await redis.del(keys);
  });

  const http = () => request(app.getHttpServer());
  const placed = async (overrides: object = {}) => {
    const shopper = await (await new Shopper(app).add(variantId, 2)).prove();
    const { order } = await shopper.place(PaymentMethod.COD, overrides);
    return { shopper, order };
  };

  describe('access', () => {
    it('is only for the browser that placed the order', async () => {
      const { shopper, order } = await placed();
      const path = `/store/orders/${order.orderNumber}`;
      expect(await shopper.view(order.orderNumber.toLowerCase())).toEqual(order);
      const stranger = (await placed()).shopper;
      await stranger.get(path).expect(404);
      await stranger.post(`${path}/cancel`, { reason: 'OTHER' }).expect(404);
      await stranger.post(`${path}/payments`).expect(404);
      await stranger.post(`${path}/payments/verify`).expect(404);
      await stranger.post(`${path}/switch-to-cod`).expect(404);
      const signedIn = await signInByPhone(app);
      await signedIn.get(path).expect(404);
      await signedIn.get(`/account${path.slice('/store'.length)}`).expect(404);
    });

    it('cannot be forged', async () => {
      const { order } = await placed();
      const [{ id }] = (await db.query(`SELECT id FROM orders WHERE order_number = $1`, [
        order.orderNumber,
      ])) as [{ id: string }];
      const forged = `${id}.${Date.now() + 1000_000}.${'a'.repeat(64)}`;
      await http()
        .get(`${API}/store/orders/${order.orderNumber}`)
        .set('Cookie', `sa_orders=${forged}`)
        .expect(404);
      await http()
        .get(`${API}/store/orders/${order.orderNumber}`)
        .set('Cookie', 'sa_orders=~~x.y.z')
        .expect(404);
    });

    it('asks a customer with an expired session to refresh it', async () => {
      const { order } = await placed();
      await http()
        .get(`${API}/store/orders/${order.orderNumber}`)
        .set('Cookie', 'sa_customer_access=expired')
        .expect(401);
    });
  });

  describe('of an account', () => {
    it('include guest orders with the phone, once it is proved', async () => {
      const { shopper, order } = await placed();
      await redis.del(`contact:wait:phone:${shopper.phone}`);
      const session = await signInByPhone(app, shopper.phone);
      const res = await session.get('/account/orders').expect(200);
      expect(res.body.meta).toEqual({ page: 1, pageSize: 20, total: 1 });
      expect(res.body.data).toMatchObject([
        {
          orderNumber: order.orderNumber,
          status: CustomerOrderStatus.PLACED,
          itemCount: 2,
          firstItem: { nameEn: 'Product', quantity: 2 },
        },
      ]);
      const detail = await session.get(`/account/orders/${order.orderNumber}`).expect(200);
      expect((detail.body.data as CustomerOrderDto).address.addressLine1).toContain('Gulberg');
      // The account can act on it from any browser.
      await session
        .post(`/store/orders/${order.orderNumber}/cancel`, { reason: 'OTHER' })
        .expect(200);
    });

    it('include guest orders with the email, once it is confirmed, but nobody else’s', async () => {
      const email = uniqueEmail('buyer');
      const mine = await insertOrder(db, { email });
      const other = await signInByPhone(app);
      const taken = await insertOrder(db, { email, customerId: other.id });
      const session = await registerByEmail(app, email);
      const rows = (await db.query(
        `SELECT id, customer_id FROM orders WHERE id = ANY($1::uuid[]) ORDER BY id`,
        [[mine, taken]],
      )) as unknown[];
      expect(rows).toEqual([
        { id: mine, customer_id: session.id },
        { id: taken, customer_id: other.id },
      ]);
    });

    it('need a session', async () => {
      await http().get(`${API}/account/orders`).expect(401);
    });
  });

  describe('tracking', () => {
    it('shows a masked order to whoever has the link', async () => {
      const { shopper, order } = await placed({
        email: 'ayesha@example.pk',
        customerNote: 'Gate 2',
      });
      const res = await http().get(`${API}/store/track/${order.trackingToken}`).expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.data).toMatchObject({
        orderNumber: order.orderNumber,
        status: CustomerOrderStatus.PLACED,
        name: 'A***',
        phone: `${shopper.phone.slice(0, 6)}***${shopper.phone.slice(-4)}`,
        cityEn: 'Lahore',
        codAmountDue: order.total,
        lines: [{ nameEn: 'Product', quantity: 2 }],
        timeline: [{ status: CustomerOrderStatus.PLACED }],
      });
      const text = JSON.stringify(res.body);
      for (const secret of [
        shopper.phone,
        'Ayesha',
        'ayesha@example.pk',
        'Gulberg',
        'Gate 2',
        'unitPrice',
      ]) {
        expect(text).not.toContain(secret);
      }
    });

    it('answers 404 to unknown and malformed links', async () => {
      await http()
        .get(`${API}/store/track/${'x'.repeat(43)}`)
        .expect(404);
      await http().get(`${API}/store/track/short`).expect(404);
    });

    it('is found by order number and phone, with one answer for every mistake', async () => {
      const { shopper, order } = await placed();
      const lookup = (orderNumber: string, phone: string) =>
        http().post(`${API}/store/track/lookup`).send({ orderNumber, phone });
      const found = await lookup(
        ` ${order.orderNumber.toLowerCase()} `,
        shopper.phone.replace('+92', '0'),
      ).expect(200);
      expect(found.body.data).toEqual({ token: order.trackingToken });
      const wrongPhone = await lookup(order.orderNumber, uniquePhone()).expect(404);
      const wrongNumber = await lookup('ORD-2020-999999', shopper.phone).expect(404);
      expect(wrongPhone.body.error.message).toBe(wrongNumber.body.error.message);
      await lookup('nonsense', shopper.phone).expect(400);
    });

    it('takes a few tries per minute, and a few wrong ones per order and day', async () => {
      const { shopper, order } = await placed();
      const lookup = (phone: string) =>
        http().post(`${API}/store/track/lookup`).send({ orderNumber: order.orderNumber, phone });
      for (let i = 0; i < OrderLimits.LOOKUPS_PER_IP_PER_MINUTE; i += 1) {
        await lookup(uniquePhone()).expect(404);
      }
      await lookup(shopper.phone).expect(429);
      const reset = async () => redis.del(await redis.keys('throttle:*'));
      for (let i = OrderLimits.LOOKUPS_PER_IP_PER_MINUTE; i < 20; i += 1) {
        await reset();
        await lookup(uniquePhone()).expect(404);
      }
      await reset();
      const res = await lookup(shopper.phone).expect(429);
      expect(res.body.error.code).toBe(ErrorCode.RATE_LIMITED);
    });
  });
});
