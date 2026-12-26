import { getDataSourceToken } from '@nestjs/typeorm';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorCode, SystemRole } from '@storeapp/shared';
import type Redis from 'ioredis';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import { createTestApp } from './support/create-test-app';
import {
  CUSTOMER_PASSWORD,
  lastMessage,
  registerByEmail,
  signInByPhone,
  tokenOf,
  uniquePhone,
} from './support/customers';
import { API, auditEntries, cookiesOf, createStaff, signIn, uniqueEmail } from './support/staff';

const AUTH = `${API}/auth/customer`;

describe('Customer sign-up and sign-in (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let http: ReturnType<typeof request>;
  const post = (path: string, body: object) => http.post(`${AUTH}${path}`).send(body);
  const codeOf = (res: request.Response) => (res.body as { error: { code: string } }).error.code;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<DataSource>(getDataSourceToken());
    redis = app.get<Redis>(REDIS);
    http = request(app.getHttpServer());
  });
  afterAll(() => app.close());
  /** The limits have their own tests; everywhere else one address may ask again at once. */
  const resetLimits = async () => {
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
  };
  beforeEach(resetLimits);

  describe('phone codes', () => {
    it('creates an account the first time and signs in the next', async () => {
      const phone = uniquePhone();
      const first = await signInByPhone(app, phone);
      expect(first.login.body.data).toMatchObject({
        isNew: true,
        customer: { phoneE164: phone, email: null, fullName: null, hasPassword: false },
      });
      await first.get('/account/profile').expect(200);

      await resetLimits();
      const second = await signInByPhone(app, `0${phone.slice(3)}`);
      expect(second.login.body.data).toMatchObject({ isNew: false, customer: { id: first.id } });

      const [entry] = await auditEntries(db, 'auth.login', first.id);
      expect(entry).toMatchObject({ actor_type: 'CUSTOMER', metadata: { method: 'phone_code' } });
    });

    it('sets httpOnly cookies apart from the staff ones', async () => {
      const session = await signInByPhone(app);
      const cookies = session.login.headers['set-cookie'] as unknown as string[];
      expect(cookies.find((c) => c.startsWith('sa_customer_access='))).toMatch(/HttpOnly/);
      expect(cookies.find((c) => c.startsWith('sa_customer_refresh='))).toMatch(
        /Path=\/api\/v1\/auth\/customer;.*HttpOnly/,
      );
      expect(cookies.find((c) => c.startsWith('sa_customer_csrf='))).not.toMatch(/HttpOnly/);
      expect(JSON.stringify(session.login.body)).not.toMatch(/token/i);
    });

    it('stores neither the code in Redis nor in the message log', async () => {
      const phone = uniquePhone();
      await post('/otp/request', { phone, locale: 'ur' }).expect(202);
      const { code } = (await lastMessage(app, phone))!.values;
      const record = await redis.hgetall(`otp:login::${phone}`);
      expect(record.mac).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(record)).not.toContain(code);
      expect(await redis.ttl(`otp:login::${phone}`)).toBeLessThanOrEqual(300);
      const [log] = await db.query(`SELECT * FROM message_logs WHERE recipient = $1`, [phone]);
      expect(log).toMatchObject({ channel: 'SMS', template_event: 'OTP', locale: 'ur' });
    });

    it('works once, ends after five wrong tries and says so', async () => {
      const phone = uniquePhone();
      await post('/otp/request', { phone, locale: 'en' }).expect(202);
      const code = (await lastMessage(app, phone))!.values.code!;
      const wrong = code === '000000' ? '000001' : '000000';
      const attempt = (value: string) =>
        post('/otp/verify', { phone, code: value, locale: 'en' }).expect(400);
      for (let i = 0; i < 4; i++) {
        expect(codeOf(await attempt(wrong))).toBe(ErrorCode.OTP_INVALID);
      }
      expect(codeOf(await attempt(wrong))).toBe(ErrorCode.OTP_ATTEMPTS_EXCEEDED);
      expect(codeOf(await attempt(code))).toBe(ErrorCode.OTP_ATTEMPTS_EXCEEDED);

      await resetLimits();
      await post('/otp/request', { phone, locale: 'en' }).expect(202);
      const fresh = (await lastMessage(app, phone))!.values.code!;
      await post('/otp/verify', { phone, code: fresh, locale: 'en' }).expect(200);
      expect(codeOf(await attempt(fresh))).toBe(ErrorCode.OTP_INVALID);
    });

    it('sends one code a minute and five an hour, and says how long to wait', async () => {
      const phone = uniquePhone();
      await post('/otp/request', { phone, locale: 'en' }).expect(202);
      const soon = await post('/otp/request', { phone, locale: 'en' }).expect(429);
      expect(soon.body.error.code).toBe(ErrorCode.OTP_RATE_LIMITED);
      const [detail] = soon.body.error.details;
      expect(detail.field).toBe('retryAfterSeconds');
      expect(Number(detail.message)).toBeGreaterThan(50);

      for (let i = 0; i < 4; i++) {
        await redis.del(`contact:wait:phone:${phone}`);
        await post('/otp/request', { phone, locale: 'en' }).expect(202);
      }
      await redis.del(`contact:wait:phone:${phone}`);
      const sixth = await post('/otp/request', { phone, locale: 'en' }).expect(429);
      expect(Number(sixth.body.error.details[0].message)).toBeGreaterThan(3000);
    });

    it('sends twenty codes an hour to one IP address', async () => {
      for (let i = 0; i < 20; i++) {
        await post('/otp/request', { phone: uniquePhone(), locale: 'en' }).expect(202);
      }
      await post('/otp/request', { phone: uniquePhone(), locale: 'en' }).expect(429);
    });

    it.each(['12345', '+14155238886', '042 35761234', ''])(
      'refuses the number %j',
      async (phone) => {
        const res = await post('/otp/request', { phone, locale: 'en' }).expect(400);
        expect(res.body.error).toMatchObject({
          code: ErrorCode.VALIDATION_FAILED,
          details: [expect.objectContaining({ field: 'phone' })],
        });
      },
    );

    it('keeps a suspended customer out and ends their sessions at once', async () => {
      const phone = uniquePhone();
      const session = await signInByPhone(app, phone);
      await db.query(`UPDATE customers SET status = 'SUSPENDED' WHERE id = $1`, [session.id]);
      await session.get('/account/profile').expect(401);
      await session.post('/auth/customer/refresh').expect(401);

      await resetLimits();
      await post('/otp/request', { phone, locale: 'en' }).expect(202);
      const { code } = (await lastMessage(app, phone))!.values;
      const res = await post('/otp/verify', { phone, code, locale: 'en' }).expect(403);
      expect(codeOf(res)).toBe(ErrorCode.ACCOUNT_SUSPENDED);
    });
  });

  describe('email and password', () => {
    const register = (email: string, password = CUSTOMER_PASSWORD, fullName = 'Ayesha Khan') =>
      post('/register/email', { fullName, email, password, locale: 'en' });
    const login = (identifier: string, password = CUSTOMER_PASSWORD) =>
      post('/login', { identifier, password });

    it('signs up, confirms the address and signs in', async () => {
      const email = uniqueEmail('Customer');
      const session = await registerByEmail(app, email);
      expect(session.login.body.data).toMatchObject({
        customer: { email: email.toLowerCase(), fullName: 'Ayesha Khan', hasPassword: true },
        session: { accessExpiresAt: expect.any(String) },
      });
      await session.get('/account/profile').expect(200);
      await login(email.toUpperCase()).expect(200);
      const [created] = await auditEntries(db, 'customer.create', session.id);
      expect(JSON.stringify(created)).not.toContain(email.toLowerCase());
      expect(JSON.stringify(created)).not.toContain('Ayesha Khan');
    });

    it('does not sign in before the address is confirmed, and sends the link again', async () => {
      const email = uniqueEmail('customer');
      await register(email).expect(202);
      const first = tokenOf((await lastMessage(app, email))!.values.link);
      await resetLimits();
      const res = await login(email).expect(403);
      expect(codeOf(res)).toBe(ErrorCode.EMAIL_NOT_VERIFIED);
      expect(cookiesOf(res).sa_customer_access).toBeUndefined();
      const second = tokenOf((await lastMessage(app, email))!.values.link);
      expect(second).not.toBe(first);
      // Within the limits it keeps the link they already have.
      await login(email).expect(403);
      expect(tokenOf((await lastMessage(app, email))!.values.link)).toBe(second);
      await login(email, 'some-other-password').expect(401);
    });

    it('answers the same for an address that has an account, and tells its owner', async () => {
      const email = uniqueEmail('customer');
      const owner = await registerByEmail(app, email);
      await resetLimits();
      const res = await register(email, 'attackers-password', 'Mallory').expect(202);
      expect(res.body).toEqual({ data: null });
      expect((await lastMessage(app, email))!.event).toBe('ACCOUNT_EXISTS');
      await login(email).expect(200);
      await login(email, 'attackers-password').expect(401);
      const profile = await owner.get('/account/profile').expect(200);
      expect(profile.body.data.fullName).toBe('Ayesha Khan');
    });

    it('asks for the password, so nobody can plant an account behind your address', async () => {
      const email = uniqueEmail('customer');
      await register(email, 'attackers-password', 'Mallory').expect(202);
      const planted = tokenOf((await lastMessage(app, email))!.values.link);
      const missing = await post('/verify-email', { token: planted }).expect(400);
      expect(codeOf(missing)).toBe(ErrorCode.PASSWORD_REQUIRED);
      const wrong = await post('/verify-email', { token: planted, password: 'my-guess' });
      expect([wrong.status, codeOf(wrong)]).toEqual([401, ErrorCode.INVALID_CREDENTIALS]);

      // The owner signs up themselves: the earlier link and password are void.
      await resetLimits();
      await register(email).expect(202);
      const own = tokenOf((await lastMessage(app, email))!.values.link);
      const old = await post('/verify-email', { token: planted, password: 'attackers-password' });
      expect([old.status, codeOf(old)]).toEqual([400, ErrorCode.LINK_INVALID]);
      const ok = await post('/verify-email', { token: own, password: CUSTOMER_PASSWORD });
      expect(ok.body.data.customer.fullName).toBe('Ayesha Khan');
      await post('/verify-email', { token: own, password: CUSTOMER_PASSWORD }).expect(400);
    });

    it('locks password sign-in after five wrong passwords, but not codes', async () => {
      const phone = uniquePhone();
      const session = await signInByPhone(app, phone);
      session.track(
        await session.post('/account/password', { newPassword: CUSTOMER_PASSWORD }).expect(200),
      );
      for (let i = 0; i < 4; i++) await login(phone, 'wrong-password').expect(401);
      const locked = await login(phone, 'wrong-password').expect(423);
      expect(codeOf(locked)).toBe(ErrorCode.ACCOUNT_LOCKED);
      await login(phone).expect(423);
      expect(await auditEntries(db, 'auth.locked', session.id)).toHaveLength(1);
      const [failed] = await auditEntries(db, 'auth.login_failed', session.id);
      expect(JSON.stringify(failed)).not.toContain(phone);

      await resetLimits();
      await signInByPhone(app, phone);
    });

    it('gives the same answer for unknown accounts', async () => {
      for (const identifier of ['nobody@e2e.test', '0300 0000001', 'my-password-by-mistake']) {
        const res = await login(identifier).expect(401);
        expect(codeOf(res)).toBe(ErrorCode.INVALID_CREDENTIALS);
      }
      const recent = await auditEntries(db, 'auth.login_failed');
      expect(JSON.stringify(recent)).not.toContain('by-mistake');
    });
  });

  describe('forgotten passwords', () => {
    it('resets with an emailed link, once, and ends every session', async () => {
      const email = uniqueEmail('customer');
      const session = await registerByEmail(app, email);
      await resetLimits();
      await post('/password/forgot', { email, locale: 'ur' }).expect(202);
      const message = (await lastMessage(app, email))!;
      expect(message.event).toBe('PASSWORD_RESET');
      expect(message.values.link).toContain('/ur/reset-password#token=');
      const token = tokenOf(message.values.link);

      await post('/password/reset', { token, password: 'a-brand-new-password' }).expect(204);
      await session.get('/account/profile').expect(401);
      await post('/login', { identifier: email, password: CUSTOMER_PASSWORD }).expect(401);
      await post('/login', { identifier: email, password: 'a-brand-new-password' }).expect(200);
      const again = await post('/password/reset', { token, password: 'yet-another-one' });
      expect(codeOf(again)).toBe(ErrorCode.LINK_INVALID);
    });

    it('resets with a code to the phone, which is no good for signing in', async () => {
      const phone = uniquePhone();
      await signInByPhone(app, phone);
      await resetLimits();
      await post('/password/forgot', { phone, locale: 'en' }).expect(202);
      const { code } = (await lastMessage(app, phone))!.values;
      await post('/otp/verify', { phone, code, locale: 'en' }).expect(400);
      await post('/password/reset-with-code', {
        phone,
        code,
        password: 'a-brand-new-password',
      }).expect(204);
      await post('/login', { identifier: phone, password: 'a-brand-new-password' }).expect(200);
    });

    it('looks the same for an address or number without an account, and sends nothing', async () => {
      const email = uniqueEmail('nobody');
      const phone = uniquePhone();
      await post('/password/forgot', { email, locale: 'en' }).expect(202);
      await post('/password/forgot', { phone, locale: 'en' }).expect(202);
      expect(await lastMessage(app, email)).toBeNull();
      expect(await lastMessage(app, phone)).toBeNull();
      const guess = () =>
        post('/password/reset-with-code', { phone, code: '000000', password: 'long-enough-pw' });
      for (let i = 0; i < 4; i++) expect(codeOf(await guess())).toBe(ErrorCode.OTP_INVALID);
      expect(codeOf(await guess())).toBe(ErrorCode.OTP_ATTEMPTS_EXCEEDED);
    });

    it('needs an email or a phone', () => post('/password/forgot', { locale: 'en' }).expect(400));
  });

  describe('sessions', () => {
    it('refreshes, detects a replayed token and signs out', async () => {
      const session = await signInByPhone(app);
      const stolen = cookiesOf(session.login).sa_customer_refresh!;
      await session.post('/auth/customer/refresh').expect(200);
      await session.get('/account/profile').expect(200);

      // Outside the grace window for two tabs, the old token means theft.
      const [sid] = await redis.smembers(`sess:user:customer:${session.id}`);
      await redis.hset(`sess:${sid}`, 'rotatedAt', String(Date.now() - 60_000));
      await http
        .post(`${AUTH}/refresh`)
        .set('Cookie', [`sa_customer_refresh=${stolen}`, 'sa_customer_csrf=t'])
        .set('X-CSRF-Token', 't')
        .expect(401);
      await session.get('/account/profile').expect(401);
      expect(await auditEntries(db, 'auth.refresh_reuse', session.id)).toHaveLength(1);

      const other = await signInByPhone(app);
      await other.post('/auth/customer/logout').expect(204);
      await other.get('/account/profile').expect(401);
    });

    it('requires the CSRF header', async () => {
      const session = await signInByPhone(app);
      const res = await session.agent.patch(`${API}/account/profile`).send({ fullName: 'X' });
      expect([res.status, codeOf(res)]).toEqual([403, ErrorCode.CSRF_TOKEN_INVALID]);
    });

    it('keeps staff and customers apart', async () => {
      const customer = await signInByPhone(app);
      await customer.get('/admin/message-templates').expect(401);
      const access = cookiesOf(customer.login).sa_customer_access;
      await http
        .get(`${API}/auth/staff/me`)
        .set('Cookie', [`sa_staff_access=${access}`])
        .expect(401);
      const staff = await createStaff(db, { roles: [SystemRole.SUPER_ADMIN] });
      const session = await signIn(app, staff.email);
      await session.get('/account/profile').expect(401);
      const refresh = cookiesOf(session.login).sa_staff_refresh;
      await http
        .post(`${AUTH}/refresh`)
        .set('Cookie', [`sa_customer_refresh=${refresh}`, 'sa_customer_csrf=t'])
        .set('X-CSRF-Token', 't')
        .expect(401);
    });
  });
});
