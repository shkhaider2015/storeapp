import type { NestExpressApplication } from '@nestjs/platform-express';
import { CouponState, ErrorCode, SystemRole } from '@storeapp/shared';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { uuidv7 } from '../src/core/database/uuid';
import { type CartDto } from '../src/modules/cart/dto/cart.dto';
import { type CouponDto } from '../src/modules/coupons/dto/coupon.dto';
import { createPublishedCategory, createPublishedProduct, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { signInByPhone, uniquePhone } from './support/customers';
import { insertOrder } from './support/orders';
import {
  API,
  auditEntries,
  cookiesOf,
  createRole,
  createStaff,
  signIn,
  type StaffSession,
} from './support/staff';

type Agent = ReturnType<typeof request.agent>;
type Product = Awaited<ReturnType<typeof createPublishedProduct>>;

const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

describe('Coupons (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: StaffSession;
  let clothing: string;
  let shirts: string;
  let shirt: Product;
  let saleScarf: Product;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    clothing = await createPublishedCategory(admin);
    shirts = await createPublishedCategory(admin, clothing);
    // Rs 2,000 in a subcategory; Rs 500 on sale, elsewhere.
    shirt = await createPublishedProduct(db, admin, { categoryId: shirts, price: 200_000 });
    saleScarf = await createPublishedProduct(db, admin, { price: 50_000, compareAtPrice: 80_000 });
  });
  afterAll(() => app.close());

  const newCode = () => unique('C').toUpperCase();
  const body = (overrides: object = {}) => ({
    code: newCode(),
    type: 'PERCENTAGE',
    value: 1000,
    scope: 'ALL',
    ...overrides,
  });
  const create = async (overrides: object = {}): Promise<CouponDto> =>
    (await admin.post('/admin/coupons', body(overrides)).expect(201)).body.data as CouponDto;
  const redeem = async (
    couponId: string,
    by: { customerId?: string; phone?: string; status?: string },
  ) =>
    db.query(
      `INSERT INTO coupon_redemptions (id, coupon_id, order_id, customer_id, phone_e164, discount_amount, status, reversed_at)
       VALUES ($1, $2, $3, $4, $5, 100, $6::text, CASE WHEN $6::text = 'REVERSED' THEN now() END)`,
      [
        uuidv7(),
        couponId,
        await insertOrder(db),
        by.customerId ?? null,
        by.phone ?? uniquePhone(),
        by.status ?? 'ACTIVE',
      ],
    );

  describe('admin', () => {
    it('needs coupons.manage', async () => {
      const code = unique('NO_COUPONS_').toUpperCase();
      await createRole(db, code, ['catalog.view']);
      const other = await signIn(app, (await createStaff(db, { roles: [code] })).email);
      await other.get('/admin/coupons').expect(403);
      await other.post('/admin/coupons', body()).expect(403);
      await request(app.getHttpServer()).get(`${API}/admin/coupons`).expect(401);
    });

    it('creates, reads, edits and deletes a coupon, and audits it', async () => {
      const code = newCode();
      const coupon = await create({
        code: ` ${code.toLowerCase()} `,
        description: 'Winter sale',
        maxDiscount: 50_000,
        minOrderValue: 100_000,
        startsAt: '2026-12-01T00:00:00+05:00',
        usageLimitTotal: 100,
        scope: 'CATEGORIES',
        categoryIds: [clothing],
      });
      expect(coupon).toMatchObject({
        code,
        startsAt: '2026-11-30T19:00:00.000Z',
        endsAt: null,
        timesUsed: 0,
        state: 'ACTIVE',
        excludeSaleItems: false,
        paymentMethodRestriction: 'ANY',
        categories: [{ id: clothing }],
        products: [],
        version: 1,
      });
      const path = `/admin/coupons/${coupon.id}`;
      const edited = await admin
        .patch(path, {
          version: 1,
          scope: 'PRODUCTS',
          categoryIds: [],
          productIds: [shirt.productId],
        })
        .expect(200);
      expect(edited.body.data).toMatchObject({
        categories: [],
        products: [{ id: shirt.productId, nameEn: 'Product' }],
        maxDiscount: 50_000,
      });
      await admin.patch(path, { version: 1, value: 500 }).expect(409);
      expect((await auditEntries(db, 'coupon.create', coupon.id)).length).toBe(1);
      expect((await auditEntries(db, 'coupon.update', coupon.id)).length).toBe(1);
      expect(
        (await auditEntries(db, 'coupon_category.delete', `${coupon.id}:${clothing}`)).length,
      ).toBe(1);

      const { version } = edited.body.data as CouponDto;
      await admin.delete(`${path}?version=${version}`).expect(204);
      await admin.get(path).expect(404);
      // The code is free again.
      await create({ code });
    });

    it('refuses a code in use, in any case', async () => {
      const { code } = await create();
      const res = await admin
        .post('/admin/coupons', body({ code: code.toLowerCase() }))
        .expect(409);
      expect(res.body.error.details).toMatchObject([{ field: 'code' }]);
    });

    it.each([
      ['a bad code', { code: 'a b' }, 'code'],
      ['more than 100 %', { value: 10_001 }, 'value'],
      ['no percentage', { value: 0 }, 'value'],
      ['a cap on a fixed amount', { type: 'FIXED', maxDiscount: 5 }, 'maxDiscount'],
      ['a value for free shipping', { type: 'FREE_SHIPPING' }, 'value'],
      ['an end before the start', { startsAt: inHours(2), endsAt: inHours(1) }, 'endsAt'],
      ['a date without an offset', { startsAt: '2026-12-01T00:00:00' }, 'startsAt'],
      ['no categories', { scope: 'CATEGORIES' }, 'categoryIds'],
      ['unknown products', { scope: 'PRODUCTS', productIds: [uuidv7()] }, 'productIds'],
      ['a use limit of 0', { usageLimitTotal: 0 }, 'usageLimitTotal'],
    ])('refuses %s', async (_name, overrides, field) => {
      const res = await admin.post('/admin/coupons', body(overrides)).expect(400);
      expect((res.body.error.details as { field: string }[]).map((d) => d.field)).toContain(field);
    });

    it('does not change the code or the type', async () => {
      const { id } = await create();
      await admin.patch(`/admin/coupons/${id}`, { version: 1, code: 'OTHER' }).expect(400);
      await admin.patch(`/admin/coupons/${id}`, { version: 1, type: 'FIXED' }).expect(400);
    });

    it('finds coupons by text and by the state the list shows', async () => {
      const prefix = newCode();
      const make = (suffix: string, overrides: object) =>
        create({ code: `${prefix}-${suffix}`, ...overrides });
      await make('ON', { startsAt: inHours(-1), endsAt: inHours(1) });
      await make('OFF', { isActive: false, endsAt: inHours(-1) });
      await make('SOON', { startsAt: inHours(1) });
      await make('OLD', { endsAt: inHours(-1) });
      const used = await make('USED', { usageLimitTotal: 1, startsAt: inHours(1) });
      await db.query(`UPDATE coupons SET times_used = 1 WHERE id = $1`, [used.id]);

      const list = async (query: string) =>
        (await admin.get(`/admin/coupons?search=${prefix.toLowerCase()}${query}`).expect(200)).body
          .data as CouponDto[];
      expect(await list('')).toHaveLength(5);
      const expected = {
        ACTIVE: 'ON',
        DISABLED: 'OFF',
        SCHEDULED: 'SOON',
        EXPIRED: 'OLD',
        USED_UP: 'USED',
      };
      for (const state of Object.values(CouponState)) {
        const found = await list(`&state=${state}`);
        expect(found.map((c) => [c.code, c.state])).toEqual([
          [`${prefix}-${expected[state]}`, state],
        ]);
      }
    });

    it('lists redemptions with a masked phone', async () => {
      const { id } = await create();
      await redeem(id, { phone: '+923001234567' });
      const res = await admin.get(`/admin/coupons/${id}/redemptions`).expect(200);
      expect(res.body.meta.total).toBe(1);
      expect(res.body.data[0]).toMatchObject({
        discountAmount: 100,
        status: 'ACTIVE',
        customerId: null,
      });
      expect(JSON.stringify(res.body)).not.toContain('3001234567');
      await admin.get(`/admin/coupons/${uuidv7()}/redemptions`).expect(404);
    });
  });

  describe('in the cart', () => {
    let agent: Agent;
    beforeEach(async () => {
      agent = request.agent(app.getHttpServer());
      for (const { variantId } of [shirt, saleScarf]) {
        await agent.post(`${API}/store/cart/items`).send({ variantId, quantity: 1 }).expect(200);
      }
    });
    const apply = (code: string) => agent.put(`${API}/store/cart/coupon`).send({ code });
    const applied = async (code: string) => (await apply(code).expect(200)).body.data as CartDto;

    it('takes off what the server works out, and shares it over the lines', async () => {
      const { code } = await create({ value: 1500 });
      const cart = await applied(code.toLowerCase());
      expect(cart).toMatchObject({
        coupon: { code, type: 'PERCENTAGE', problem: null },
        subtotal: 250_000,
        discountTotal: 37_500,
        total: 212_500,
      });
      expect(cart.lines.map((l) => l.discount)).toEqual([30_000, 7_500]);

      const removed = await agent.delete(`${API}/store/cart/coupon`).expect(200);
      expect(removed.body.data).toMatchObject({ coupon: null, discountTotal: 0, total: 250_000 });
    });

    it('covers subcategories, single products, and leaves out sale items', async () => {
      const inClothing = await create({ scope: 'CATEGORIES', categoryIds: [clothing] });
      expect((await applied(inClothing.code)).lines.map((l) => l.discount)).toEqual([20_000, 0]);
      const onScarf = await create({ scope: 'PRODUCTS', productIds: [saleScarf.productId] });
      expect((await applied(onScarf.code)).lines.map((l) => l.discount)).toEqual([0, 5_000]);
      const fullPrice = await create({ excludeSaleItems: true });
      expect((await applied(fullPrice.code)).lines.map((l) => l.discount)).toEqual([20_000, 0]);
    });

    it('replaces the coupon: an order takes one', async () => {
      const [first, second] = [await create(), await create({ type: 'FIXED', value: 1_000 })];
      await applied(first.code);
      expect(await applied(second.code)).toMatchObject({
        coupon: { code: second.code },
        discountTotal: 1_000,
      });
    });

    it.each<[string, object, number, string]>([
      ['disabled', { isActive: false }, 404, ErrorCode.COUPON_NOT_FOUND],
      ['not started', { startsAt: inHours(1) }, 409, ErrorCode.COUPON_NOT_STARTED],
      ['expired', { endsAt: inHours(-1) }, 409, ErrorCode.COUPON_EXPIRED],
      ['below the minimum', { minOrderValue: 250_001 }, 409, ErrorCode.COUPON_MIN_ORDER],
    ])(
      'refuses one that is %s, and keeps the cart as it was',
      async (_name, overrides, status, code) => {
        const good = await create();
        await applied(good.code);
        const coupon = await create(overrides);
        const res = await apply(coupon.code).expect(status);
        expect(res.body.error.code).toBe(code);
        if (code === ErrorCode.COUPON_MIN_ORDER) {
          expect(res.body.error.details).toEqual([{ field: 'minOrderValue', message: '250001' }]);
        }
        const cart = (await agent.get(`${API}/store/cart`)).body.data as CartDto;
        expect(cart.coupon!.code).toBe(good.code);
      },
    );

    it('refuses unknown codes, used-up coupons, and one for other products', async () => {
      expect((await apply('NO-SUCH-CODE').expect(404)).body.error.code).toBe(
        ErrorCode.COUPON_NOT_FOUND,
      );
      await apply('!').expect(400);
      const usedUp = await create({ usageLimitTotal: 1 });
      await db.query(`UPDATE coupons SET times_used = 1 WHERE id = $1`, [usedUp.id]);
      expect((await apply(usedUp.code).expect(409)).body.error.code).toBe(ErrorCode.COUPON_USED_UP);
      const other = await createPublishedProduct(db, admin);
      const elsewhere = await create({ scope: 'PRODUCTS', productIds: [other.productId] });
      expect((await apply(elsewhere.code).expect(409)).body.error.code).toBe(
        ErrorCode.COUPON_NOT_APPLICABLE,
      );
    });

    it('stays in the cart without a discount while a rule is broken', async () => {
      const { code } = await create({ minOrderValue: 250_000 });
      await applied(code);
      const path = `${API}/store/cart/items/${saleScarf.variantId}`;
      const less = (await agent.delete(path).expect(200)).body.data as CartDto;
      expect(less).toMatchObject({
        coupon: { code, problem: ErrorCode.COUPON_MIN_ORDER, minOrderValue: 250_000 },
        discountTotal: 0,
        total: 200_000,
        canCheckout: true,
      });
      const more = await agent
        .patch(`${API}/store/cart/items/${shirt.variantId}`)
        .send({ quantity: 2 })
        .expect(200);
      expect(more.body.data).toMatchObject({ coupon: { problem: null }, discountTotal: 40_000 });
    });

    it('counts uses by the account and by its phone, but not reversed ones', async () => {
      const phone = uniquePhone();
      const customer = await signInByPhone(app, phone);
      await customer
        .post('/store/cart/items', { variantId: shirt.variantId, quantity: 1 })
        .expect(200);
      const put = (code: string) => customer.put('/store/cart/coupon', { code });

      const reversed = await create({ usageLimitPerCustomer: 1 });
      await redeem(reversed.id, { customerId: customer.id, status: 'REVERSED' });
      await redeem(reversed.id, {});
      await put(reversed.code).expect(200);

      const byAccount = await create({ usageLimitPerCustomer: 1 });
      await redeem(byAccount.id, { customerId: customer.id });
      expect((await put(byAccount.code).expect(409)).body.error.code).toBe(
        ErrorCode.COUPON_ALREADY_USED,
      );
      const asGuest = await create({ usageLimitPerCustomer: 1 });
      await redeem(asGuest.id, { phone });
      expect((await put(asGuest.code).expect(409)).body.error.code).toBe(
        ErrorCode.COUPON_ALREADY_USED,
      );
      expect(cookiesOf(customer.login).sa_customer_csrf).toBeDefined();
    });
  });
});
