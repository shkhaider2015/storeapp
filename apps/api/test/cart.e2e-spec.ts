import type { NestExpressApplication } from '@nestjs/platform-express';
import { CartLimits, ErrorCode, SystemRole } from '@storeapp/shared';
import type Redis from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import { type CartDto } from '../src/modules/cart/dto/cart.dto';
import { createPublishedCategory, createPublishedProduct, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import {
  CustomerSession,
  lastMessage,
  registerByEmail,
  signInByPhone,
  uniquePhone,
} from './support/customers';
import { API, cookiesOf, createStaff, signIn, type StaffSession } from './support/staff';

type Agent = ReturnType<typeof request.agent>;
type Product = Awaited<ReturnType<typeof createPublishedProduct>>;

describe('Cart (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let admin: StaffSession;
  let category: string;
  let shirt: Product;
  let scarf: Product;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    redis = app.get<Redis>(REDIS);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    category = await createPublishedCategory(admin);
    shirt = await createPublishedProduct(db, admin, { categoryId: category, price: 200_000 });
    scarf = await createPublishedProduct(db, admin, {
      categoryId: category,
      price: 50_000,
      compareAtPrice: 80_000,
      isReturnable: false,
      stock: 3,
    });
  });
  afterAll(() => app.close());
  beforeEach(async () => {
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
  });

  const guest = () => request.agent(app.getHttpServer());
  const add = (agent: Agent, { variantId }: { variantId: string }, quantity = 1) =>
    agent.post(`${API}/store/cart/items`).send({ variantId, quantity });
  const cartOf = async (agent: Agent): Promise<CartDto> =>
    (await agent.get(`${API}/store/cart`).expect(200)).body.data as CartDto;
  const quantities = (cart: CartDto) => cart.lines.map((l) => [l.variantId, l.quantity]);
  const errorCode = (res: request.Response) => (res.body as { error: { code: string } }).error.code;
  /** Stock changes go through the API like everything else. */
  const setStock = async (product: Product, stock: number) => {
    const [row] = (await db.query(`SELECT stock FROM product_variants WHERE id = $1`, [
      product.variantId,
    ])) as { stock: number }[];
    const delta = stock - row!.stock;
    if (!delta) return;
    await admin
      .post('/admin/inventory/adjustments', {
        variantId: product.variantId,
        type: 'MANUAL_ADJUSTMENT',
        delta,
        reason: 'test',
      })
      .set('Idempotency-Key', unique('cart-stock-key-'))
      .expect(201);
  };

  describe('of a guest', () => {
    it('is empty without a cookie, and gets one with the first item', async () => {
      const agent = guest();
      const empty = await agent.get(`${API}/store/cart`).expect(200);
      expect(empty.headers['cache-control']).toBe('no-store');
      expect(empty.headers['set-cookie']).toBeUndefined();
      expect(empty.body.data).toMatchObject({
        lines: [],
        itemCount: 0,
        total: 0,
        canCheckout: false,
      });

      const res = await add(agent, shirt, 2).expect(200);
      const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
        c.startsWith('sa_cart='),
      );
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);
      expect(cookie).toMatch(/Path=\/api/);
      expect(await redis.ttl(`cart:g:{${cookiesOf(res).sa_cart}}`)).toBeGreaterThan(
        (CartLimits.GUEST_TTL_DAYS - 1) * 86_400,
      );
      expect(res.body.data).toEqual(await cartOf(agent));
    });

    it('shows live prices, the options and the final sale note', async () => {
      const agent = guest();
      await add(agent, shirt, 2).expect(200);
      await add(agent, scarf).expect(200);
      const cart = await cartOf(agent);
      expect(cart).toMatchObject({
        itemCount: 3,
        subtotal: 450_000,
        discountTotal: 0,
        total: 450_000,
        coupon: null,
        canCheckout: true,
        mergeNotices: [],
      });
      expect(cart.lines).toMatchObject([
        {
          variantId: shirt.variantId,
          unitPrice: 200_000,
          subtotal: 400_000,
          isReturnable: true,
          problem: null,
        },
        { variantId: scarf.variantId, compareAtPrice: 80_000, isReturnable: false },
      ]);
      expect(cart.lines[0]!.image).not.toBeNull();
      expect(JSON.stringify(cart)).not.toMatch(/stock/i);
    });

    it('adds up, changes and removes quantities, in the order they were added', async () => {
      const agent = guest();
      await add(agent, shirt).expect(200);
      await add(agent, scarf).expect(200);
      await add(agent, shirt, 2).expect(200);
      expect(quantities(await cartOf(agent))).toEqual([
        [shirt.variantId, 3],
        [scarf.variantId, 1],
      ]);
      const path = `${API}/store/cart/items/${shirt.variantId}`;
      const changed = await agent.patch(path).send({ quantity: 1 }).expect(200);
      expect(quantities(changed.body.data as CartDto)[0]).toEqual([shirt.variantId, 1]);
      const removed = await agent.delete(path).expect(200);
      expect(quantities(removed.body.data as CartDto)).toEqual([[scarf.variantId, 1]]);
      await agent.delete(path).expect(200);
      expect((await agent.patch(path).send({ quantity: 1 })).status).toBe(404);
    });

    it('counts every one of several clicks at once', async () => {
      const agent = guest();
      await add(agent, shirt).expect(200);
      await Promise.all(Array.from({ length: 5 }, () => add(agent, shirt).expect(200)));
      expect((await cartOf(agent)).itemCount).toBe(6);
    });

    it('checks the stock and the limit per item without telling the stock', async () => {
      const agent = guest();
      const over = await add(agent, scarf, 4).expect(409);
      expect(errorCode(over)).toBe(ErrorCode.INSUFFICIENT_STOCK);
      expect(over.body.error.message).not.toMatch(/\d/);
      await add(agent, scarf, 3).expect(200);
      expect(errorCode(await add(agent, scarf).expect(409))).toBe(ErrorCode.INSUFFICIENT_STOCK);

      await add(agent, shirt, 10).expect(200);
      expect(errorCode(await add(agent, shirt).expect(409))).toBe(ErrorCode.QUANTITY_LIMIT_REACHED);
      await add(agent, shirt, 11).expect(400);
      await add(agent, shirt, 0).expect(400);
    });

    it('refuses what is not for sale', async () => {
      const draft = await createPublishedProduct(db, admin, { categoryId: category });
      const { body } = await admin.get(`/admin/products/${draft.productId}`);
      await admin
        .post(`/admin/products/${draft.productId}/unpublish`, { version: body.data.version })
        .expect(200);
      await add(guest(), draft).expect(404);
      await add(guest(), { variantId: '00000000-0000-7000-8000-000000000000' }).expect(404);
    });

    it('warns about items that sold out, ran low or left the shop, and does not charge them', async () => {
      const [gone, low, soldOut] = (await Promise.all(
        [1, 2, 3].map(() => createPublishedProduct(db, admin, { categoryId: category, stock: 5 })),
      )) as [Product, Product, Product];
      const agent = guest();
      for (const product of [gone, low, soldOut]) await add(agent, product, 4).expect(200);

      const { body } = await admin.get(`/admin/products/${gone.productId}`);
      await admin
        .post(`/admin/products/${gone.productId}/archive`, { version: body.data.version })
        .expect(200);
      await setStock(low, 2);
      await setStock(soldOut, 0);

      const cart = await cartOf(agent);
      expect(cart.lines.map((l) => [l.problem, l.subtotal])).toEqual([
        ['UNAVAILABLE', 0],
        ['NOT_ENOUGH_STOCK', 400_000],
        ['OUT_OF_STOCK', 0],
      ]);
      expect(cart).toMatchObject({ total: 400_000, canCheckout: false });

      // Lowering is always allowed; raising is not.
      const path = `${API}/store/cart/items/${low.variantId}`;
      await agent.patch(path).send({ quantity: 3 }).expect(200);
      await agent.patch(path).send({ quantity: 4 }).expect(409);
      const fixed = await agent.patch(path).send({ quantity: 2 }).expect(200);
      expect((fixed.body.data as CartDto).lines[1]!.problem).toBeNull();
    });

    it('never uses an id the browser made up', async () => {
      const id = 'x'.repeat(43);
      const res = await request(app.getHttpServer())
        .post(`${API}/store/cart/items`)
        .set('Cookie', `sa_cart=${id}`)
        .send({ variantId: shirt.variantId, quantity: 1 })
        .expect(200);
      expect(cookiesOf(res).sa_cart).not.toBe(id);
      expect(await redis.exists(`cart:g:{${id}}`)).toBe(0);
    });
  });

  describe('of a customer', () => {
    it('needs the CSRF header, and is the same on every device', async () => {
      const phone = uniquePhone();
      const first = await signInByPhone(app, phone);
      await add(first.agent, shirt).expect(403);
      await first
        .post('/store/cart/items', { variantId: shirt.variantId, quantity: 2 })
        .expect(200);
      await redis.del(await redis.keys('contact:*'));
      const second = await signInByPhone(app, phone);
      expect(quantities(await cartOf(second.agent))).toEqual([[shirt.variantId, 2]]);
      expect(quantities(await cartOf(guest()))).toEqual([]);
    });

    it('counts every one of several clicks at once', async () => {
      const customer = await signInByPhone(app);
      const body = { variantId: shirt.variantId, quantity: 1 };
      await Promise.all(
        Array.from({ length: 5 }, () => customer.post('/store/cart/items', body).expect(200)),
      );
      expect((await cartOf(customer.agent)).itemCount).toBe(5);
    });

    it('asks to refresh an expired session instead of showing a guest cart', async () => {
      const res = await request(app.getHttpServer())
        .get(`${API}/store/cart`)
        .set('Cookie', 'sa_customer_access=expired')
        .expect(401);
      expect(errorCode(res)).toBe(ErrorCode.SESSION_EXPIRED);
    });
  });

  describe('merging on sign-in', () => {
    /** Signs in on a browser that already has a guest cart. */
    async function signInOn(agent: Agent, phone: string): Promise<CustomerSession> {
      const keys = await redis.keys('contact:*');
      if (keys.length) await redis.del(keys);
      await agent
        .post(`${API}/auth/customer/otp/request`)
        .send({ phone, locale: 'en' })
        .expect(202);
      const code = (await lastMessage(app, phone))!.values.code;
      const res = await agent
        .post(`${API}/auth/customer/otp/verify`)
        .send({ phone, code, locale: 'en' })
        .expect(200);
      return new CustomerSession(agent, cookiesOf(res).sa_customer_csrf!, res);
    }

    it('moves a guest cart into a new account and forgets the guest cart', async () => {
      const agent = guest();
      const guestId = cookiesOf(await add(agent, shirt, 2).expect(200)).sa_cart!;
      const customer = await signInOn(agent, uniquePhone());
      const res = await customer.get('/store/cart').expect(200);
      expect(quantities(res.body.data as CartDto)).toEqual([[shirt.variantId, 2]]);
      expect(cookiesOf(res).sa_cart).toBe('');
      expect(await redis.keys(`cart:g:{${guestId}}*`)).toEqual([]);
    });

    it('adds up with the account’s cart, up to the stock, and says what was left out once', async () => {
      const phone = uniquePhone();
      const before = await signInByPhone(app, phone);
      const put = (p: Product, quantity: number) =>
        before.post('/store/cart/items', { variantId: p.variantId, quantity }).expect(200);
      await put(shirt, 1);
      await put(scarf, 2);

      const soldOut = await createPublishedProduct(db, admin, { categoryId: category, stock: 1 });
      const agent = guest();
      await add(agent, shirt, 3).expect(200);
      await add(agent, scarf, 2).expect(200);
      await add(agent, soldOut).expect(200);
      await setStock(soldOut, 0);

      await signInOn(agent, phone);
      const cart = await cartOf(agent);
      expect(quantities(cart)).toEqual([
        [shirt.variantId, 4],
        [scarf.variantId, 3],
      ]);
      expect(cart.mergeNotices.map((n) => n.notice)).toEqual(['REDUCED', 'REMOVED']);
      expect((await cartOf(agent)).mergeNotices).toEqual([]);
    });

    it('happens once when two requests come together', async () => {
      const agent = guest();
      await add(agent, shirt, 2).expect(200);
      await signInOn(agent, uniquePhone());
      await Promise.all([cartOf(agent), cartOf(agent), cartOf(agent)]);
      expect((await cartOf(agent)).itemCount).toBe(2);
    });

    it('also happens when the first request changes the cart, whichever way one signs in', async () => {
      const customer = await registerByEmail(app);
      const other = guest();
      await add(other, shirt).expect(200);
      const res = await other
        .post(`${API}/auth/customer/login`)
        .send({
          identifier: customer.login.body.data.customer.email,
          password: 'customer-long-password',
        })
        .expect(200);
      const session = new CustomerSession(other, cookiesOf(res).sa_customer_csrf!, res);
      const added = await session
        .post('/store/cart/items', { variantId: shirt.variantId, quantity: 1 })
        .expect(200);
      expect((added.body.data as CartDto).itemCount).toBe(2);
    });

    it('keeps the account’s coupon, or takes the guest’s', async () => {
      const code = unique('MERGE').toUpperCase();
      await admin
        .post('/admin/coupons', { code, type: 'FIXED', value: 100, scope: 'ALL' })
        .expect(201);
      const agent = guest();
      await add(agent, shirt).expect(200);
      await agent.put(`${API}/store/cart/coupon`).send({ code }).expect(200);
      await signInOn(agent, uniquePhone());
      expect((await cartOf(agent)).coupon).toMatchObject({ code, problem: null });
    });
  });
});
