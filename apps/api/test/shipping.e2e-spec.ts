import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorCode, SystemRole } from '@storeapp/shared';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { type AdminCityDto } from '../src/modules/geography/city.dto';
import { type ShippingZoneDto } from '../src/modules/shipping/dto/shipping-zone.dto';
import { ShippingFeesService } from '../src/modules/shipping/services/shipping-fees.service';
import { createPublishedProduct, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { signInByPhone } from './support/customers';
import { API, auditEntries, createStaff, signIn, type StaffSession } from './support/staff';

describe('Shipping zones and cities (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: StaffSession;
  let fees: ShippingFeesService;
  let defaultFee: number;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    fees = app.get(ShippingFeesService);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    // Other suites edit the settings.
    defaultFee = (await admin.get('/admin/settings').expect(200)).body.data.defaultShippingFee;
    await setThreshold(null);
  });
  afterEach(() => setThreshold(null));
  afterAll(() => app.close());

  const city = async (): Promise<AdminCityDto> =>
    (
      await admin
        .post('/admin/cities', { nameEn: unique('City '), nameUr: 'شہر', province: 'SINDH' })
        .expect(201)
    ).body.data as AdminCityDto;
  const zone = async (overrides: object = {}): Promise<ShippingZoneDto> =>
    (
      await admin
        .post('/admin/shipping/zones', { name: unique('Zone '), fee: 15_000, ...overrides })
        .expect(201)
    ).body.data as ShippingZoneDto;
  const setThreshold = async (freeShippingThreshold: number | null) => {
    const { body } = await admin.get('/admin/settings').expect(200);
    if (body.data.freeShippingThreshold === freeShippingThreshold) return;
    await admin
      .patch('/admin/settings/operational', { version: body.data.version, freeShippingThreshold })
      .expect(200);
  };

  it('needs shipping.manage', async () => {
    const picker = await signIn(app, (await createStaff(db, { roles: [SystemRole.PICKER] })).email);
    await picker.get('/admin/shipping/zones').expect(403);
    await picker.get('/admin/cities').expect(403);
    await request(app.getHttpServer()).get(`${API}/admin/cities`).expect(401);
  });

  describe('fees', () => {
    it('come from the city’s zone, or else from the store', async () => {
      const { id } = await city();
      await setThreshold(500_000);
      expect(await fees.rateFor(id)).toEqual({ fee: defaultFee, freeThreshold: 500_000 });

      const { id: zoneId } = await zone({ cityIds: [id] });
      expect(await fees.rateFor(id)).toEqual({ fee: 15_000, freeThreshold: 500_000 });
      await admin
        .patch(`/admin/shipping/zones/${zoneId}`, {
          version: 1,
          fee: 0,
          freeShippingThreshold: 90_000,
        })
        .expect(200);
      expect(await fees.rateFor(id)).toEqual({ fee: 0, freeThreshold: 90_000 });

      await admin
        .patch(`/admin/shipping/zones/${zoneId}`, { version: 2, isActive: false })
        .expect(200);
      expect(await fees.rateFor(id)).toEqual({ fee: defaultFee, freeThreshold: 500_000 });
    });

    it('are refused for a city we do not deliver to', async () => {
      const { id } = await city();
      await admin.patch(`/admin/cities/${id}`, { version: 1, isActive: false }).expect(200);
      await expect(fees.rateFor(id)).rejects.toMatchObject({ code: ErrorCode.VALIDATION_FAILED });
    });

    it('tell the cart how much is missing for free delivery, unless it depends on the city', async () => {
      const product = await createPublishedProduct(db, admin, { price: 100_000 });
      const agent = request.agent(app.getHttpServer());
      const add = async () =>
        (
          await agent
            .post(`${API}/store/cart/items`)
            .send({ variantId: product.variantId, quantity: 1 })
            .expect(200)
        ).body.data.freeShippingRemaining as number | null;
      expect(await add()).toBeNull();
      await setThreshold(250_000);
      expect(await add()).toBe(50_000);
      expect(await add()).toBe(0);

      const own = await zone({ freeShippingThreshold: 900_000 });
      expect((await agent.get(`${API}/store/cart`)).body.data.freeShippingRemaining).toBeNull();
      await admin.delete(`/admin/shipping/zones/${own.id}?version=1`).expect(204);
    });
  });

  describe('zones', () => {
    it('take cities over from other zones, one audit entry each, and give them back', async () => {
      const [a, b] = [await city(), await city()];
      const first = await zone({ cityIds: [a.id, b.id] });
      expect(first.cities.map((c) => c.id).sort()).toEqual([a.id, b.id].sort());
      const second = await zone({ cityIds: [b.id] });

      const { body } = await admin.get('/admin/shipping/zones').expect(200);
      const cityIds = (id: string) =>
        (body.data as ShippingZoneDto[]).find((z) => z.id === id)!.cities.map((c) => c.id);
      expect(cityIds(first.id)).toEqual([a.id]);
      expect(cityIds(second.id)).toEqual([b.id]);
      expect(await auditEntries(db, 'city.update', b.id)).toHaveLength(2);

      await admin.delete(`/admin/shipping/zones/${second.id}?version=1`).expect(204);
      const list = await admin.get(`/admin/cities?search=${encodeURIComponent(b.nameEn)}`);
      expect(list.body.data).toMatchObject([{ id: b.id, shippingZone: null, isActive: true }]);
      expect(await auditEntries(db, 'shipping_zone.delete', second.id)).toHaveLength(1);
    });

    it('refuses a name in use, unknown cities, a negative fee and an old version', async () => {
      const { id, name } = await zone();
      const post = (body: object) => admin.post('/admin/shipping/zones', body);
      await post({ name: name.toUpperCase(), fee: 1 }).expect(409);
      await post({ name: unique('Z'), fee: 1, cityIds: [id] }).expect(400);
      await post({ name: unique('Z'), fee: -1 }).expect(400);
      await post({ name: unique('Z'), fee: 1.5 }).expect(400);
      await admin.patch(`/admin/shipping/zones/${id}`, { version: 9, fee: 1 }).expect(409);
      await admin.delete(`/admin/shipping/zones/${id}?version=9`).expect(409);
    });
  });

  describe('cities', () => {
    it('are created, edited, filtered and hidden from customers', async () => {
      const created = await city();
      const { id: shippingZoneId, name } = await zone();
      const edited = await admin
        .patch(`/admin/cities/${created.id}`, {
          version: 1,
          shippingZoneId,
          aliases: [' Old Town '],
        })
        .expect(200);
      expect(edited.body.data).toMatchObject({
        shippingZone: { id: shippingZoneId, name },
        aliases: ['Old Town'],
        version: 2,
      });
      const ids = async (query: string) =>
        ((await admin.get(`/admin/cities?${query}`).expect(200)).body.data as AdminCityDto[]).map(
          (c) => c.id,
        );
      expect(await ids(`zoneId=${shippingZoneId}`)).toEqual([created.id]);
      expect(await ids('search=old%20town&province=SINDH')).toEqual([created.id]);
      expect(await ids('search=old%20town&province=PUNJAB')).toEqual([]);
      expect(await ids('search=old%20town&zoneId=none')).toEqual([]);
      await admin.get('/admin/cities?zoneId=nope').expect(400);

      const offered = async () =>
        ((await admin.get('/store/cities')).body.data as { id: string }[]).some(
          (c) => c.id === created.id,
        );
      expect(await offered()).toBe(true);
      await admin.patch(`/admin/cities/${created.id}`, { version: 2, isActive: false }).expect(200);
      expect(await offered()).toBe(false);
    });

    it('refuses a name twice in one province and an unknown zone', async () => {
      const { id, nameEn } = await city();
      const input = { nameEn, nameUr: 'شہر' };
      await admin.post('/admin/cities', { ...input, province: 'SINDH' }).expect(409);
      await admin.post('/admin/cities', { ...input, province: 'PUNJAB' }).expect(201);
      await admin.patch(`/admin/cities/${id}`, { version: 1, shippingZoneId: id }).expect(400);
    });

    it('are deleted only while no address uses them', async () => {
      const [free, used] = [await city(), await city()];
      await admin.delete(`/admin/cities/${free.id}?version=1`).expect(204);
      const customer = await signInByPhone(app);
      await customer
        .post('/account/addresses', {
          fullName: 'Ayesha Khan',
          phoneE164: '03001234567',
          cityId: used.id,
          addressLine1: 'House 1',
        })
        .expect(201);
      const res = await admin.delete(`/admin/cities/${used.id}?version=1`).expect(409);
      expect(res.body.error.code).toBe(ErrorCode.CITY_IN_USE);
    });
  });
});
