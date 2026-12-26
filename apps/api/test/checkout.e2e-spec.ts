import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  CodProblem,
  CustomerOrderStatus,
  ErrorCode,
  OrderLimits,
  PaymentMethod,
  PaymentStatus,
  RiskSignal,
  SystemRole,
} from '@storeapp/shared';
import type Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import { type PlacedOrderDto } from '../src/modules/checkout/dto/checkout.dto';
import { createPublishedCategory, createPublishedProduct, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { type CustomerSession, lastMessage, signInByPhone } from './support/customers';
import { cityId, insertOrder, mockGateway, Shopper, stockOf } from './support/orders';
import { auditEntries, cookiesOf, createStaff, signIn, type StaffSession } from './support/staff';

const { COD, ONLINE } = PaymentMethod;
type Product = Awaited<ReturnType<typeof createPublishedProduct>>;

describe('Checkout (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let admin: StaffSession;
  let category: string;
  let shirt: Product;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    redis = app.get<Redis>(REDIS);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    category = await createPublishedCategory(admin);
    shirt = await product({ stock: 1000, price: 200_000 });
    await settings({ defaultShippingFee: 25_000, freeShippingThreshold: null, codFee: 5_000 });
  });
  afterAll(async () => {
    await settings({
      codFee: 0,
      codEnabled: true,
      codMaxOrderValue: null,
      freeShippingThreshold: null,
    });
    await app.close();
  });
  beforeEach(async () => {
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
  });

  const product = (options: Parameters<typeof createPublishedProduct>[2]) =>
    createPublishedProduct(db, admin, { categoryId: category, ...options });
  const settings = async (patch: object) => {
    const { version } = (await admin.get('/admin/settings').expect(200)).body.data as {
      version: number;
    };
    await admin.patch('/admin/settings/operational', { version, ...patch }).expect(200);
  };
  const coupon = async (overrides: object = {}): Promise<string> => {
    const code = unique('CO').toUpperCase();
    await admin
      .post('/admin/coupons', { code, type: 'PERCENTAGE', value: 1000, scope: 'ALL', ...overrides })
      .expect(201);
    return code;
  };
  const guest = async (variantId = shirt.variantId, quantity = 1) =>
    (await new Shopper(app).add(variantId, quantity)).prove();
  const codeOf = (res: request.Response) => (res.body as { error: { code: string } }).error.code;
  const detailsOf = (res: request.Response) =>
    (res.body as { error: { details: Record<string, unknown>[] } }).error.details;
  const row = async (orderNumber: string) => {
    const [order] = (await db.query(`SELECT * FROM orders WHERE order_number = $1`, [
      orderNumber,
    ])) as Record<string, unknown>[];
    return order!;
  };

  describe('quote', () => {
    it('adds delivery with the city and the COD fee with the method', async () => {
      const shopper = await new Shopper(app).add(shirt.variantId, 2);
      const start = await shopper.quote({ cityId: undefined });
      expect(start).toMatchObject({
        subtotal: 400_000,
        shippingFee: null,
        codFee: 0,
        total: 400_000,
        phoneVerified: false,
        canPlaceOrder: false,
        paymentMethods: [
          { method: ONLINE, available: true, fee: 0 },
          { method: COD, available: true, problem: null, fee: 5_000 },
        ],
      });
      expect(await shopper.quote({ paymentMethod: ONLINE })).toMatchObject({ total: 425_000 });
      expect(await shopper.quote({ paymentMethod: COD })).toMatchObject({
        shippingFee: 25_000,
        codFee: 5_000,
        total: 430_000,
      });
    });

    it('is fine with an empty cart', async () => {
      expect(await new Shopper(app).quote()).toMatchObject({ lines: [], canPlaceOrder: false });
    });

    it('offers no cash on delivery above the maximum or when it is off', async () => {
      const shopper = await new Shopper(app).add(shirt.variantId, 2);
      const problem = async () =>
        (await shopper.quote({ paymentMethod: ONLINE })).paymentMethods[1]!.problem;
      await settings({ codMaxOrderValue: 429_999 });
      expect(await problem()).toBe(CodProblem.OVER_MAX_VALUE);
      await settings({ codMaxOrderValue: 430_000 });
      expect(await problem()).toBeNull();
      await settings({ codEnabled: false, codMaxOrderValue: null });
      expect(await problem()).toBe(CodProblem.DISABLED);
      await settings({ codEnabled: true });
    });

    it('tells that a phone is blocked only to whoever proved it', async () => {
      const shopper = await new Shopper(app).add(shirt.variantId);
      await admin
        .put('/admin/risk/phones', { phone: shopper.phone, status: 'BLOCKED', reason: 'Refuses' })
        .expect(200);
      expect((await shopper.quote({ paymentMethod: COD })).paymentMethods[1]).toMatchObject({
        available: true,
      });
      await shopper.prove();
      const quote = await shopper.quote({ paymentMethod: COD });
      expect(quote.paymentMethods).toMatchObject([
        { method: ONLINE, available: true },
        { method: COD, available: false, problem: CodProblem.NOT_AVAILABLE },
      ]);
      expect(quote.canPlaceOrder).toBe(false);
      expect((await shopper.quote({ paymentMethod: ONLINE })).canPlaceOrder).toBe(true);

      const refused = await shopper.order(COD);
      expect(refused.status).toBe(409);
      expect(codeOf(refused)).toBe(ErrorCode.COD_NOT_AVAILABLE);
      expect(detailsOf(refused)[0]!.message).toBe(CodProblem.NOT_AVAILABLE);
    });
  });

  describe('phone proof', () => {
    it('is needed, and good for its own number only', async () => {
      const shopper = await new Shopper(app).add(shirt.variantId);
      const without = await shopper.order(COD);
      expect(without.status).toBe(403);
      expect(codeOf(without)).toBe(ErrorCode.PHONE_NOT_VERIFIED);

      const other = await new Shopper(app).prove();
      shopper.token = other.token;
      expect(codeOf(await shopper.order(COD))).toBe(ErrorCode.PHONE_NOT_VERIFIED);

      await shopper.prove();
      expect((await shopper.order(COD)).status).toBe(201);
    });

    it('cannot be forged or used later', async () => {
      const shopper = await guest();
      const [expires, mac] = shopper.token!.split('.');
      shopper.token = `${Number(expires) + 60_000}.${mac}`;
      expect((await shopper.quote()).phoneVerified).toBe(false);
      shopper.token = `${expires}.${mac}`;
      expect((await shopper.quote()).phoneVerified).toBe(true);
      const later = Number(expires) + 1;
      jest.spyOn(Date, 'now').mockReturnValue(later);
      const quote = await shopper.quote();
      jest.restoreAllMocks();
      expect(quote.phoneVerified).toBe(false);
    });

    it('refuses a wrong code, and a sign-in code is no checkout code', async () => {
      const shopper = new Shopper(app);
      await shopper
        .post('/auth/customer/otp/request', { phone: shopper.phone, locale: 'en' })
        .expect(202);
      const { code } = (await lastMessage(app, shopper.phone))!.values;
      const res = await shopper
        .post('/store/checkout/otp/verify', { phone: shopper.phone, code })
        .expect(400);
      expect(codeOf(res)).toBe(ErrorCode.OTP_INVALID);
    });

    it('is not needed for the own number of a signed-in customer', async () => {
      const session = await signInByPhone(app);
      const shopper = shopperOf(session);
      await shopper.add(shirt.variantId);
      expect(await shopper.quote({ paymentMethod: COD })).toMatchObject({
        phoneVerified: true,
        canPlaceOrder: true,
      });
      const { order } = await shopper.place(COD);
      expect((await row(order.orderNumber)).customer_id).toBe(session.id);
      const list = await session.get('/account/orders').expect(200);
      expect(list.body.data[0]).toMatchObject({ orderNumber: order.orderNumber, itemCount: 1 });
    });
  });

  const shopperOf = (session: CustomerSession) => {
    const { phoneE164 } = session.login.body.data.customer as { phoneE164: string };
    return new Shopper(app, phoneE164, session.agent, session.csrf);
  };

  describe('placing an order', () => {
    it('with cash on delivery takes the stock, empties the cart and sends the message', async () => {
      const scarf = await product({ stock: 5, price: 50_000, isReturnable: false });
      const shopper = await guest(scarf.variantId, 2);
      const email = `${unique('buyer')}@e2e.test`;
      const res = await shopper.order(COD, { email, customerNote: 'Call first' });
      expect(res.status).toBe(201);
      const { order, payment } = res.body.data as PlacedOrderDto;
      expect(payment).toBeNull();
      const year = new Intl.DateTimeFormat('en', {
        year: 'numeric',
        timeZone: 'Asia/Karachi',
      }).format(new Date());
      expect(order).toMatchObject({
        orderNumber: expect.stringMatching(new RegExp(`^ORD-${year}-\\d{6}$`)) as string,
        status: CustomerOrderStatus.PLACED,
        paymentMethod: COD,
        paymentStatus: PaymentStatus.COD_PENDING,
        contactPhoneE164: shopper.phone,
        contactEmail: email,
        customerNote: 'Call first',
        address: { cityEn: 'Lahore', phoneE164: shopper.phone },
        lines: [
          {
            nameUr: 'مصنوعہ',
            quantity: 2,
            unitPrice: 50_000,
            subtotal: 100_000,
            isReturnable: false,
          },
        ],
        subtotal: 100_000,
        shippingFee: 25_000,
        codFee: 5_000,
        total: 130_000,
        payUntil: null,
        canPay: false,
        canCancel: true,
        timeline: [{ status: CustomerOrderStatus.PLACED }],
      });
      expect(await stockOf(db, scarf.variantId)).toBe(3);
      const movements = (await db.query(
        `SELECT m.type, m.quantity_delta, m.actor_type FROM inventory_movements m
           JOIN orders o ON o.id = m.reference_id WHERE o.order_number = $1`,
        [order.orderNumber],
      )) as unknown[];
      expect(movements).toEqual([{ type: 'SALE', quantity_delta: -2, actor_type: 'CUSTOMER' }]);
      const stock = await admin.get(`/admin/inventory?search=${order.lines[0]!.sku}`).expect(200);
      expect(stock.body.data[0]).toMatchObject({ stock: 3, committed: 2, onHand: 5 });

      expect((await shopper.get('/store/cart').expect(200)).body.data.lines).toEqual([]);
      for (const to of [shopper.phone, email]) {
        expect(await lastMessage(app, to)).toMatchObject({
          event: 'ORDER_CONFIRMATION',
          values: {
            orderNumber: order.orderNumber,
            total: 'Rs 1,300',
            link: expect.stringContaining(`/en/track/${order.trackingToken}`) as string,
          },
        });
      }
      const { id, placed_ip: ip } = await row(order.orderNumber);
      expect(ip).not.toBeNull();
      const [created] = await auditEntries(db, 'order.create', id as string);
      expect(JSON.stringify(created)).not.toContain(shopper.phone);
      expect(JSON.stringify(created)).not.toContain(order.trackingToken);
    });

    it('numbers orders without gaps, also when one is refused', async () => {
      const first = (await (await guest()).place(COD)).order.orderNumber;
      const refused = await (await guest()).order(COD, { expectedTotal: 1 });
      expect(codeOf(refused)).toBe(ErrorCode.TOTAL_CHANGED);
      const second = (await (await guest()).place(COD)).order.orderNumber;
      expect(Number(second.slice(-6))).toBe(Number(first.slice(-6)) + 1);
    });

    it('compares the total the customer saw, and never uses it', async () => {
      const shopper = await guest();
      const res = await shopper.order(COD, { expectedTotal: 100 });
      expect(res.status).toBe(409);
      expect(detailsOf(res)).toEqual([{ field: 'expectedTotal', message: '230000' }]);
      expect((await shopper.quote()).lines).toHaveLength(1);
    });

    it('checks what was sent', async () => {
      const shopper = await guest();
      await shopper
        .post('/store/checkout/orders', {})
        .set('Idempotency-Key', randomUUID())
        .expect(400);
      const unknownCity = { cityId: randomUUID(), addressLine1: 'House 12' };
      expect((await shopper.order(COD, { address: unknownCity })).status).toBe(400);
      expect((await shopper.order(COD, { address: undefined })).status).toBe(400);
      expect((await shopper.order(COD, { paymentMethod: 'CARD' })).status).toBe(400);
      expect(codeOf(await (await new Shopper(app).prove()).order(COD))).toBe(ErrorCode.CART_EMPTY);
    });

    it('needs an Idempotency-Key and replays the first answer, with its cookies', async () => {
      const shopper = await guest();
      const { total } = await shopper.quote({ paymentMethod: COD });
      const body = {
        fullName: 'Ayesha Khan',
        phone: shopper.phone,
        address: { cityId: await cityId(app), addressLine1: 'House 12, Street 4' },
        paymentMethod: COD,
        locale: 'ur',
        expectedTotal: total,
        phoneVerificationToken: shopper.token,
      };
      const missing = await shopper.post('/store/checkout/orders', body).expect(400);
      expect(codeOf(missing)).toBe(ErrorCode.IDEMPOTENCY_KEY_REQUIRED);

      const key = randomUUID();
      const send = () => shopper.post('/store/checkout/orders', body).set('Idempotency-Key', key);
      const first = await send().expect(201);
      const again = await send().expect(201);
      expect(again.headers['idempotent-replayed']).toBe('true');
      expect(again.body).toEqual(first.body);
      expect(cookiesOf(again).sa_orders).toBe(cookiesOf(first).sa_orders);
      const { order } = first.body.data as { order: { orderNumber: string } };
      const [{ count }] = (await db.query(
        `SELECT count(*)::int AS count FROM orders WHERE contact_phone_e164 = $1`,
        [shopper.phone],
      )) as [{ count: number }];
      expect(count).toBe(1);
      expect((await lastMessage(app, shopper.phone))!.values.total).toBe('2,300 روپے');
      await shopper.view(order.orderNumber);
    });

    it('never sells more than there is', async () => {
      const rare = await product({ stock: 3 });
      const shoppers = await Promise.all(Array.from({ length: 6 }, () => guest(rare.variantId)));
      const answers = await Promise.all(shoppers.map((shopper) => shopper.order(COD)));
      expect(answers.filter((res) => res.status === 201)).toHaveLength(3);
      for (const res of answers.filter((r) => r.status !== 201)) {
        expect(codeOf(res)).toBe(ErrorCode.CART_NOT_ORDERABLE);
        expect(detailsOf(res)).toEqual([
          { field: 'lines', variantId: rare.variantId, message: 'OUT_OF_STOCK' },
        ]);
      }
      expect(await stockOf(db, rare.variantId)).toBe(0);
    });

    it('gives the order to the account that owns the proved phone', async () => {
      const session = await signInByPhone(app);
      const { phoneE164 } = session.login.body.data.customer as { phoneE164: string };
      await redis.del(`contact:wait:phone:${phoneE164}`);
      const shopper = await (await new Shopper(app, phoneE164).add(shirt.variantId)).prove();
      const { order } = await shopper.place(COD);
      expect((await row(order.orderNumber)).customer_id).toBe(session.id);
    });
  });

  describe('coupons', () => {
    it('are redeemed once per order, and only as often as allowed', async () => {
      const code = await coupon({ usageLimitTotal: 1 });
      const [a, b] = [await guest(), await guest()];
      await a.coupon(code);
      await b.coupon(code);
      const answers = await Promise.all([a.order(COD), b.order(COD)]);
      const placed = answers.filter((res) => res.status === 201);
      expect(placed).toHaveLength(1);
      expect(placed[0]!.body.data.order).toMatchObject({
        couponCode: code,
        discountTotal: 20_000,
        total: 210_000,
        lines: [{ discount: 20_000 }],
      });
      expect(codeOf(answers.find((res) => res.status !== 201)!)).toBe(ErrorCode.COUPON_USED_UP);
      const [used] = (await db.query(`SELECT times_used FROM coupons WHERE code = $1`, [code])) as {
        times_used: number;
      }[];
      expect(used!.times_used).toBe(1);
    });

    it('count per customer by phone too', async () => {
      const code = await coupon({ usageLimitPerCustomer: 1 });
      const shopper = await (await guest()).coupon(code);
      await shopper.place(COD);
      await shopper.add(shirt.variantId);
      await shopper.coupon(code); // The cart does not know the phone.
      expect((await shopper.quote()).coupon!.problem).toBe(ErrorCode.COUPON_ALREADY_USED);
      const stranger = new Shopper(app, shopper.phone);
      await (await stranger.add(shirt.variantId)).coupon(code);
      expect((await stranger.quote()).coupon!.problem).toBeNull();
      expect(codeOf(await shopper.order(COD))).toBe(ErrorCode.COUPON_ALREADY_USED);
    });

    it('for online payments are refused with cash on delivery', async () => {
      const shopper = await (
        await guest()
      ).coupon(await coupon({ paymentMethodRestriction: 'ONLINE' }));
      expect(await shopper.quote({ paymentMethod: COD })).toMatchObject({
        discountTotal: 0,
        canPlaceOrder: false,
        coupon: { problem: ErrorCode.COUPON_PAYMENT_METHOD },
      });
      expect(codeOf(await shopper.order(COD))).toBe(ErrorCode.COUPON_PAYMENT_METHOD);
    });
  });

  describe('risk', () => {
    const riskOf = async (orderNumber: string) => {
      const order = await row(orderNumber);
      return {
        signals: order.risk_signals as RiskSignal[],
        score: order.risk_score,
        review: order.requires_manual_review,
      };
    };

    it('flags a phone that staff flagged, for cash on delivery only', async () => {
      const shopper = await guest();
      await admin
        .put('/admin/risk/phones', { phone: shopper.phone, status: 'FLAGGED', reason: 'Watch' })
        .expect(200);
      const online = (await shopper.place(ONLINE)).order.orderNumber;
      const { score, review } = await riskOf(online);
      expect(score).toBeGreaterThanOrEqual(100);
      expect(review).toBe(false);
      await shopper.add(shirt.variantId);
      const cod = (await shopper.place(COD)).order.orderNumber;
      expect(await riskOf(cod)).toMatchObject({
        signals: expect.arrayContaining([RiskSignal.PHONE_FLAGGED]) as RiskSignal[],
        review: true,
      });
    });

    it('sees many orders, changing details, weak addresses and throw-away emails', async () => {
      const shopper = await guest();
      await insertOrder(db, { phone: shopper.phone, name: 'Bilal Ahmed', address: 'Plot 9, DHA' });
      await insertOrder(db, { phone: shopper.phone, name: 'Sana Tariq', address: 'Plot 7, DHA' });
      const { order } = await shopper.place(COD, {
        email: 'someone@mailinator.com',
        address: { cityId: await cityId(app), addressLine1: 'Near the mosque' },
      });
      const { signals, review } = await riskOf(order.orderNumber);
      expect(signals).toEqual(
        expect.arrayContaining([
          RiskSignal.MANY_ORDERS_PHONE,
          RiskSignal.CHANGING_DETAILS,
          RiskSignal.WEAK_ADDRESS,
          RiskSignal.DISPOSABLE_EMAIL,
        ]),
      );
      expect(review).toBe(true);
    });

    it('sees a high first order, but does not flag it for that alone', async () => {
      await settings({ codReviewOrderValue: 200_000 });
      const { order } = await (await guest()).place(COD);
      await settings({ codReviewOrderValue: null });
      const { signals, review } = await riskOf(order.orderNumber);
      expect(signals).toContain(RiskSignal.HIGH_VALUE_FIRST_ORDER);
      if (!signals.includes(RiskSignal.MANY_ORDERS_IP)) expect(review).toBe(false);
    });

    it('counts cash on delivery orders of a phone', async () => {
      const shopper = await guest();
      const { order } = await shopper.place(COD);
      await shopper
        .post(`/store/orders/${order.orderNumber}/cancel`, { reason: 'CHANGED_MIND' })
        .expect(200);
      const res = await admin
        .post('/admin/risk/phones/search', { phone: shopper.phone })
        .expect(200);
      expect(res.body.data).toMatchObject([{ codOrders: 1, cancelled: 1, status: 'NORMAL' }]);
    });
  });

  it('keeps the access cookie to the newest orders', async () => {
    const shopper = await guest();
    const first = (await shopper.place(COD)).order.orderNumber;
    for (let i = 0; i < OrderLimits.ACCESS_COOKIE_ORDERS_MAX; i += 1) {
      await shopper.view(first);
      await shopper.add(shirt.variantId);
      await shopper.place(COD);
    }
    await shopper.get(`/store/orders/${first}`).expect(404);
  });

  it('places the order even when the gateway does not open a page', async () => {
    const gateway = mockGateway(app);
    const shopper = await guest();
    gateway.unreachable = true;
    const { order, payment } = await shopper.place(ONLINE);
    gateway.unreachable = false;
    expect(payment).toBeNull();
    expect(order).toMatchObject({
      status: CustomerOrderStatus.AWAITING_PAYMENT,
      paymentStatus: PaymentStatus.FAILED,
      lastAttempt: 'FAILED',
      canPay: true,
      canSwitchToCod: true,
    });
    const retry = await shopper.post(`/store/orders/${order.orderNumber}/payments`).expect(200);
    expect(retry.body.data.redirectUrl).toContain('/mock-gateway/');
  });
});
