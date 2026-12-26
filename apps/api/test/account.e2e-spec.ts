import { getDataSourceToken } from '@nestjs/typeorm';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AddressLimits, ErrorCode } from '@storeapp/shared';
import type Redis from 'ioredis';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import { CustomerIdentifierVerifiedEvent } from '../src/modules/customers/events/customer-identifier-verified.event';
import { createTestApp } from './support/create-test-app';
import {
  CUSTOMER_PASSWORD,
  type CustomerSession,
  lastMessage,
  registerByEmail,
  signInByPhone,
  tokenOf,
  uniquePhone,
} from './support/customers';
import { API, auditEntries, uniqueEmail } from './support/staff';

describe('Customer account (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let lahore: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<DataSource>(getDataSourceToken());
    redis = app.get<Redis>(REDIS);
    const cities = await request(app.getHttpServer()).get(`${API}/store/cities`).expect(200);
    lahore = (cities.body.data as { id: string; nameEn: string }[]).find(
      (c) => c.nameEn === 'Lahore',
    )!.id;
  });
  afterAll(() => app.close());
  const resetLimits = async () => {
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
  };
  beforeEach(resetLimits);

  const address = (overrides: object = {}) => ({
    label: 'Home',
    fullName: 'Ayesha Khan',
    phoneE164: '0300 1234567',
    cityId: lahore,
    addressLine1: 'House 12, Street 4',
    ...overrides,
  });

  it('needs a session', async () => {
    const http = request(app.getHttpServer());
    await http.get(`${API}/account/profile`).expect(401);
    await http.get(`${API}/account/addresses`).expect(401);
    await http.post(`${API}/account/email`).send({ email: 'a@b.co', locale: 'en' }).expect(401);
  });

  it('changes the name and language, and nothing else', async () => {
    const session = await signInByPhone(app);
    const res = await session
      .patch('/account/profile', { fullName: '  Bilal  ', preferredLocale: 'ur' })
      .expect(200);
    expect(res.body.data).toMatchObject({ fullName: 'Bilal', preferredLocale: 'ur' });
    await session.patch('/account/profile', { status: 'ACTIVE' }).expect(400);
    await session.patch('/account/profile', { email: 'x@y.co' }).expect(400);
    const [entry] = await auditEntries(db, 'customer.update', session.id);
    expect(entry).toMatchObject({ actor_type: 'CUSTOMER', actor_id: session.id });
    expect(JSON.stringify(entry)).not.toContain('Bilal');
  });

  describe('addresses', () => {
    let session: CustomerSession;
    beforeAll(async () => {
      await resetLimits();
      session = await signInByPhone(app);
    });
    const list = async () =>
      (await session.get('/account/addresses').expect(200)).body.data as {
        id: string;
        label: string;
        isDefault: boolean;
      }[];

    it('keeps exactly one default', async () => {
      const home = await session.post('/account/addresses', address()).expect(201);
      expect(home.body.data).toMatchObject({
        isDefault: true,
        phoneE164: '+923001234567',
        city: { nameEn: 'Lahore', nameUr: 'لاہور', province: 'PUNJAB' },
        area: null,
      });
      const work = await session
        .post('/account/addresses', address({ label: 'Work', isDefault: true }))
        .expect(201);
      await session.post('/account/addresses', address({ label: 'Shop' })).expect(201);
      expect((await list()).map((a) => [a.label, a.isDefault])).toEqual([
        ['Work', true],
        ['Shop', false],
        ['Home', false],
      ]);

      // Saving the default without the flag keeps it.
      const kept = await session
        .put(`/account/addresses/${work.body.data.id}`, address({ label: 'Office' }))
        .expect(200);
      expect(kept.body.data).toMatchObject({ label: 'Office', isDefault: true });
      await session
        .put(`/account/addresses/${home.body.data.id}`, address({ isDefault: true }))
        .expect(200);
      expect((await list()).filter((a) => a.isDefault).map((a) => a.label)).toEqual(['Home']);

      await session.delete(`/account/addresses/${home.body.data.id}`).expect(204);
      expect((await list()).filter((a) => a.isDefault)).toHaveLength(1);
    });

    it('validates the city, phone and postal code', async () => {
      for (const bad of [
        { cityId: '0190aaaa-0000-7000-8000-000000000000' },
        { phoneE164: '123' },
        { postalCode: '54' },
        { addressLine1: '' },
      ]) {
        const res = await session.post('/account/addresses', address(bad)).expect(400);
        expect(res.body.error.details[0].field).toBe(Object.keys(bad)[0]);
      }
    });

    it('belongs to its owner only', async () => {
      const [mine] = await list();
      await resetLimits();
      const other = await signInByPhone(app);
      await other.put(`/account/addresses/${mine!.id}`, address()).expect(404);
      await other.delete(`/account/addresses/${mine!.id}`).expect(404);
      expect((await other.get('/account/addresses')).body.data).toEqual([]);
      expect((await list()).some((a) => a.id === mine!.id)).toBe(true);
    });

    it('stops at the limit, also when added at once', async () => {
      const room = AddressLimits.PER_CUSTOMER_MAX - (await list()).length;
      const results = await Promise.all(
        Array.from({ length: room + 2 }, () => session.post('/account/addresses', address())),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(room);
      const refused = results.filter((r) => r.status === 409);
      expect(refused).toHaveLength(2);
      expect(refused[0]!.body.error.code).toBe(ErrorCode.ADDRESS_LIMIT_REACHED);
    });
  });

  describe('email, phone and password', () => {
    it('adds an email once its link is opened in the same account', async () => {
      const events: CustomerIdentifierVerifiedEvent[] = [];
      app
        .get(EventEmitter2)
        .on(CustomerIdentifierVerifiedEvent.NAME, (e: CustomerIdentifierVerifiedEvent) =>
          events.push(e),
        );
      const session = await signInByPhone(app);
      const email = uniqueEmail('added');
      await session.post('/account/email', { email, locale: 'en' }).expect(202);
      expect((await session.get('/account/profile')).body.data.email).toBeNull();
      const token = tokenOf((await lastMessage(app, email))!.values.link);

      // Somebody else, or nobody, opening the link is not enough: there is no password yet.
      const http = request(app.getHttpServer());
      await http.post(`${API}/auth/customer/verify-email`).send({ token }).expect(401);

      const res = await session.post('/auth/customer/verify-email', { token }).expect(200);
      expect(res.body.data).toMatchObject({ customer: { id: session.id, email }, session: null });
      expect(events).toContainEqual(
        expect.objectContaining({ customerId: session.id, identifier: { email } }),
      );
    });

    it('refuses an email or phone of another account, but only once it is proved', async () => {
      const email = uniqueEmail('taken');
      const phone = uniquePhone();
      await registerByEmail(app, email);
      await signInByPhone(app, phone);
      await resetLimits();
      const session = await signInByPhone(app);

      await resetLimits();
      await session.post('/account/email', { email, locale: 'en' }).expect(202);
      const token = tokenOf((await lastMessage(app, email))!.values.link);
      const byEmail = await session.post('/auth/customer/verify-email', { token }).expect(409);
      expect(byEmail.body.error.code).toBe(ErrorCode.IDENTIFIER_IN_USE);

      await session.post('/account/phone', { phone, locale: 'en' }).expect(202);
      const { code } = (await lastMessage(app, phone))!.values;
      const byPhone = await session.post('/account/phone/verify', { phone, code }).expect(409);
      expect(byPhone.body.error.code).toBe(ErrorCode.IDENTIFIER_IN_USE);
    });

    it('takes an address over from a registration nobody confirmed', async () => {
      const email = uniqueEmail('squatted');
      const http = request(app.getHttpServer());
      await http
        .post(`${API}/auth/customer/register/email`)
        .send({ fullName: 'Mallory', email, password: 'attackers-password', locale: 'en' })
        .expect(202);
      await resetLimits();
      const session = await signInByPhone(app);
      await session.post('/account/email', { email, locale: 'en' }).expect(202);
      const token = tokenOf((await lastMessage(app, email))!.values.link);
      await session.post('/auth/customer/verify-email', { token }).expect(200);
      expect(await db.query(`SELECT id FROM customers WHERE email = $1`, [email])).toEqual([
        { id: session.id },
      ]);
    });

    it('binds a phone code to the account that asked for it', async () => {
      const phone = uniquePhone();
      const asker = await registerByEmail(app);
      await asker.post('/account/phone', { phone, locale: 'en' }).expect(202);
      const { code } = (await lastMessage(app, phone))!.values;
      const other = await signInByPhone(app);
      await other.post('/account/phone/verify', { phone, code }).expect(400);
      const res = await asker.post('/account/phone/verify', { phone, code }).expect(200);
      expect(res.body.data.phoneE164).toBe(phone);
    });

    it('sets a first password, then asks for the current one, and ends other sessions', async () => {
      const phone = uniquePhone();
      const session = await signInByPhone(app, phone);
      await resetLimits();
      const elsewhere = await signInByPhone(app, phone);
      session.track(
        await session.post('/account/password', { newPassword: CUSTOMER_PASSWORD }).expect(200),
      );
      await elsewhere.get('/account/profile').expect(401);
      expect((await session.get('/account/profile')).body.data.hasPassword).toBe(true);

      const change = (body: object) => session.post('/account/password', body);
      const newPassword = 'another-long-password';
      const missing = await change({ newPassword }).expect(400);
      expect(missing.body.error.code).toBe(ErrorCode.INVALID_CREDENTIALS);
      const same = await change({
        currentPassword: CUSTOMER_PASSWORD,
        newPassword: CUSTOMER_PASSWORD,
      }).expect(400);
      expect(same.body.error.code).toBe(ErrorCode.PASSWORD_REUSED);
      await change({ currentPassword: CUSTOMER_PASSWORD, newPassword: 'short' }).expect(400);
      await change({ currentPassword: CUSTOMER_PASSWORD, newPassword }).expect(200);
    });
  });
});
