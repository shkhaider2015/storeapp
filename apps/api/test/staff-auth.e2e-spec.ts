import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorCode, StaffAuthRules, StaffUserStatus, SystemRole } from '@storeapp/shared';
import type Redis from 'ioredis';
import { ClsService } from 'nestjs-cls';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AccessTokenService } from '../src/core/auth/access-token.service';
import { Audience, sha256 } from '../src/core/auth/auth.constants';
import { SessionStore } from '../src/core/auth/session.store';
import { AppConfig } from '../src/core/config/app-config.service';
import { REDIS } from '../src/core/redis/redis.module';
import { MockEmailProvider } from '../src/modules/email/providers/mock/mock-email.provider';
import { EmailProcessor } from '../src/modules/email/processors/email.processor';
import { MessageLogService } from '../src/modules/messaging/services/message-log.service';
import { MessageSender } from '../src/modules/messaging/services/message-sender.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { StaffService } from '../src/modules/staff/services/staff.service';
import { createTestApp } from './support/create-test-app';
import {
  API,
  auditEntries,
  cookiesOf,
  createStaff,
  lastStaffEmail,
  queuedStaffEmails,
  signIn,
  TEST_PASSWORD,
} from './support/staff';

describe('Staff auth and sessions (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    http = request(app.getHttpServer());
  });
  afterAll(async () => {
    await app.close();
  });

  describe('sign-in', () => {
    it('sets httpOnly session cookies, a readable CSRF cookie, and audits the sign-in', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const res = await http
        .post(`${API}/auth/staff/login`)
        .send({ email: user.email.toUpperCase(), password: TEST_PASSWORD })
        .expect(200);

      expect(res.body.data.user).toMatchObject({
        id: user.id,
        email: user.email,
        status: 'ACTIVE',
        roles: [expect.objectContaining({ code: 'ADMIN' })],
      });
      expect(res.body.data.user.permissions).toContain('orders.confirm');
      expect(res.body.data.user.permissions).not.toContain('staff.manage');
      expect(res.body.data).toHaveProperty('accessExpiresAt');
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|scrypt/);

      const setCookie = (res.headers['set-cookie'] as unknown as string[]).join('\n');
      expect(setCookie).toMatch(
        /sa_staff_access=[^;]+; Path=\/api; Expires=[^;]+; HttpOnly; SameSite=Lax/,
      );
      expect(setCookie).toMatch(/sa_staff_refresh=[^;]+; Path=\/api\/v1\/auth\/staff; .*HttpOnly/);
      expect(setCookie).toMatch(/sa_csrf=[^;]+; Path=\//);
      expect(setCookie).not.toMatch(/sa_csrf=[^\n]*HttpOnly/);

      const [entry] = await auditEntries(db, 'auth.login', user.id);
      expect(entry).toMatchObject({
        actor_type: 'STAFF',
        actor_id: user.id,
        actor_roles: ['ADMIN'],
        entity_type: 'staff_user',
      });
      const [{ last_login_at }] = await db.query(
        `SELECT last_login_at FROM staff_users WHERE id = $1`,
        [user.id],
      );
      expect(last_login_at).toBeInstanceOf(Date);
    });

    it('gives the same answer for a wrong password and an unknown email, and audits both', async () => {
      const user = await createStaff(db, { roles: [SystemRole.PICKER] });
      const wrong = await http
        .post(`${API}/auth/staff/login`)
        .send({ email: user.email, password: 'not-the-password' })
        .expect(401);
      const unknown = await http
        .post(`${API}/auth/staff/login`)
        .send({ email: 'nobody-here@e2e.test', password: 'not-the-password' })
        .expect(401);
      expect(wrong.body.error.code).toBe(ErrorCode.INVALID_CREDENTIALS);
      expect(unknown.body.error.code).toBe(ErrorCode.INVALID_CREDENTIALS);
      expect(wrong.body.error.message).toBe(unknown.body.error.message);
      expect(wrong.headers['set-cookie']).toBeUndefined();

      const [failed] = await auditEntries(db, 'auth.login_failed', user.id);
      expect(failed).toMatchObject({
        actor_type: 'GUEST',
        entity_type: 'staff_user',
        metadata: { reason: 'BAD_PASSWORD', email: `${user.email[0]}***@e2e.test` },
      });
      const failures = await auditEntries(db, 'auth.login_failed');
      expect(
        failures.find((f) => (f.metadata as { email: string }).email === 'n***@e2e.test'),
      ).toMatchObject({
        entity_id: null,
        metadata: { reason: 'UNKNOWN_EMAIL' },
      });
      // The full address and the password are never stored.
      expect(JSON.stringify(failures)).not.toContain('not-the-password');
      expect(JSON.stringify(failed)).not.toContain(user.email);
    });

    it(`locks the account after ${StaffAuthRules.MAX_FAILED_LOGINS} wrong passwords`, async () => {
      const user = await createStaff(db, { roles: [SystemRole.PICKER] });
      const attempt = (password: string) =>
        http.post(`${API}/auth/staff/login`).send({ email: user.email, password });

      for (let i = 1; i < StaffAuthRules.MAX_FAILED_LOGINS; i += 1) {
        expect((await attempt('wrong-password').expect(401)).body.error.code).toBe(
          ErrorCode.INVALID_CREDENTIALS,
        );
      }
      const locked = await attempt('wrong-password').expect(423);
      expect(locked.body.error.code).toBe(ErrorCode.ACCOUNT_LOCKED);
      // Even the right password is refused while locked.
      expect((await attempt(TEST_PASSWORD).expect(423)).body.error.code).toBe(
        ErrorCode.ACCOUNT_LOCKED,
      );

      const [lockEntry] = await auditEntries(db, 'auth.locked', user.id);
      expect(lockEntry).toBeDefined();
      const [lockedFailure] = await auditEntries(db, 'auth.login_failed', user.id);
      expect(lockedFailure!.metadata).toMatchObject({ reason: 'LOCKED' });

      // Once the lock expires the account works again and the counter is cleared.
      await db.query(
        `UPDATE staff_users SET locked_until = now() - interval '1 second' WHERE id = $1`,
        [user.id],
      );
      await attempt(TEST_PASSWORD).expect(200);
      const [row] = await db.query(
        `SELECT failed_login_count, locked_until FROM staff_users WHERE id = $1`,
        [user.id],
      );
      expect(row).toEqual({ failed_login_count: 0, locked_until: null });
    });

    it('refuses deactivated staff and invitees with the generic error', async () => {
      const gone = await createStaff(db, {
        roles: [SystemRole.ADMIN],
        status: StaffUserStatus.DEACTIVATED,
      });
      const res = await http
        .post(`${API}/auth/staff/login`)
        .send({ email: gone.email, password: TEST_PASSWORD })
        .expect(401);
      expect(res.body.error.code).toBe(ErrorCode.INVALID_CREDENTIALS);
      const [entry] = await auditEntries(db, 'auth.login_failed', gone.id);
      expect(entry!.metadata).toMatchObject({ reason: 'DEACTIVATED' });
    });

    it('validates the request body', async () => {
      const res = await http
        .post(`${API}/auth/staff/login`)
        .send({ email: 'not-an-email' })
        .expect(400);
      expect(res.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
    });
  });

  describe('access tokens', () => {
    it('requires a session for staff routes', async () => {
      const none = await http.get(`${API}/auth/staff/me`).expect(401);
      expect(none.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
      const garbage = await http
        .get(`${API}/auth/staff/me`)
        .set('Cookie', 'sa_staff_access=not-a-jwt')
        .expect(401);
      expect(garbage.body.error.code).toBe(ErrorCode.SESSION_EXPIRED);
    });

    it('rejects a token for another audience (customer tokens cannot call staff routes)', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const session = await signIn(app, user.email);
      const tokens = app.get(AccessTokenService);
      const [{ perms_version }] = await db.query(
        `SELECT perms_version FROM staff_users WHERE id = $1`,
        [user.id],
      );
      const customer = tokens.sign({
        sub: user.id,
        aud: Audience.CUSTOMER,
        sid: 'any-session',
        pv: perms_version,
      });
      await http
        .get(`${API}/auth/staff/me`)
        .set('Cookie', `sa_staff_access=${customer.token}`)
        .expect(401);
      await session.get('/auth/staff/me').expect(200);
    });

    it('returns the profile and effective permissions', async () => {
      const user = await createStaff(db, { roles: [SystemRole.PICKER, SystemRole.VERIFIER] });
      const session = await signIn(app, user.email);
      const res = await session.get('/auth/staff/me').expect(200);
      expect(res.body.data.permissions.sort()).toEqual([
        'fulfillment.pick',
        'fulfillment.verify',
        'inventory.view',
      ]);
      expect(res.body.data.roles.map((r: { code: string }) => r.code)).toEqual([
        'PICKER',
        'VERIFIER',
      ]);
    });
  });

  describe('CSRF (double submit)', () => {
    it('refuses mutating requests with session cookies but no matching header', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const session = await signIn(app, user.email);
      const missing = await session.agent.post(`${API}/auth/staff/logout`).expect(403);
      expect(missing.body.error.code).toBe(ErrorCode.CSRF_TOKEN_INVALID);
      const wrong = await session.agent
        .post(`${API}/auth/staff/logout`)
        .set('X-CSRF-Token', 'forged-value')
        .expect(403);
      expect(wrong.body.error.code).toBe(ErrorCode.CSRF_TOKEN_INVALID);
      // Reads need no header, and the session is still alive.
      await session.get('/auth/staff/me').expect(200);
    });
  });

  describe('refresh', () => {
    it('rotates the refresh token and issues a new access token', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const session = await signIn(app, user.email);
      const first = cookiesOf(session.login);

      const res = await session.post('/auth/staff/refresh').expect(200);
      const next = cookiesOf(res);
      expect(next.sa_staff_refresh).toBeDefined();
      expect(next.sa_staff_refresh).not.toBe(first.sa_staff_refresh);
      expect(next.sa_staff_access).toBeDefined();
      expect(res.body.data).toHaveProperty('sessionExpiresAt');
      await session.get('/auth/staff/me').expect(200);

      // Two tabs refreshing with the same token at once: the loser is refused, the session lives.
      const race = await http
        .post(`${API}/auth/staff/refresh`)
        .set('Cookie', `sa_staff_refresh=${first.sa_staff_refresh}; sa_csrf=${session.csrf}`)
        .set('X-CSRF-Token', session.csrf)
        .expect(401);
      expect(race.body.error.code).toBe(ErrorCode.SESSION_EXPIRED);
      await session.get('/auth/staff/me').expect(200);
    });

    it('revokes the whole session when an old refresh token is replayed later (theft)', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const session = await signIn(app, user.email);
      const stolen = cookiesOf(session.login).sa_staff_refresh!;
      await session.post('/auth/staff/refresh').expect(200);

      const store = app.get(SessionStore);
      // Past the grace window for concurrent refreshes.
      const replay = await store.rotate(Audience.STAFF, stolen, Date.now() + 60_000);
      expect(replay.status).toBe('reuse');
      const me = await session.get('/auth/staff/me').expect(401);
      expect(me.body.error.code).toBe(ErrorCode.SESSION_EXPIRED);
      await session.post('/auth/staff/refresh').expect(401);
    });

    it('audits a replayed token caught by the API', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const session = await signIn(app, user.email);
      const stolen = cookiesOf(session.login).sa_staff_refresh!;
      await session.post('/auth/staff/refresh').expect(200);
      // Age the rotation past the grace window.
      const redis = app.get<Redis>(REDIS);
      const sid = (await redis.get(`rt:${sha256(stolen)}`))!;
      await redis.hset(`sess:${sid}`, 'rotatedAt', String(Date.now() - 60_000));

      await http
        .post(`${API}/auth/staff/refresh`)
        .set('Cookie', `sa_staff_refresh=${stolen}; sa_csrf=x`)
        .set('X-CSRF-Token', 'x')
        .expect(401);
      const [entry] = await auditEntries(db, 'auth.refresh_reuse', user.id);
      expect(entry).toMatchObject({ actor_type: 'STAFF', actor_id: user.id });
      await session.get('/auth/staff/me').expect(401);
    });

    it('clears the cookies when there is nothing to refresh', async () => {
      const res = await http
        .post(`${API}/auth/staff/refresh`)
        .set('Cookie', 'sa_staff_refresh=unknown-token; sa_csrf=x')
        .set('X-CSRF-Token', 'x')
        .expect(401);
      expect((res.headers['set-cookie'] as unknown as string[]).join('\n')).toMatch(
        /sa_staff_access=;/,
      );
    });
  });

  describe('logout', () => {
    it('ends the session immediately and audits it', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const session = await signIn(app, user.email);
      const access = cookiesOf(session.login).sa_staff_access!;
      await session.post('/auth/staff/logout').expect(204);

      // The access token was still within its 15 minutes, but the session is gone.
      const res = await http
        .get(`${API}/auth/staff/me`)
        .set('Cookie', `sa_staff_access=${access}`)
        .expect(401);
      expect(res.body.error.code).toBe(ErrorCode.SESSION_EXPIRED);
      const [entry] = await auditEntries(db, 'auth.logout', user.id);
      expect(entry).toMatchObject({ actor_type: 'STAFF', actor_id: user.id });
    });

    it('leaves other sessions of the same user alone', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const laptop = await signIn(app, user.email);
      const phone = await signIn(app, user.email);
      await laptop.post('/auth/staff/logout').expect(204);
      await phone.get('/auth/staff/me').expect(200);
    });
  });

  describe('temporary passwords', () => {
    it('allows only profile, password change and logout until the password is changed', async () => {
      const user = await createStaff(db, {
        roles: [SystemRole.SUPER_ADMIN],
        passwordChangeRequired: true,
      });
      const session = await signIn(app, user.email);
      expect(session.login.body.data.user.passwordChangeRequired).toBe(true);

      await session.get('/auth/staff/me').expect(200);
      const blocked = await session.get('/admin/roles').expect(403);
      expect(blocked.body.error.code).toBe(ErrorCode.PASSWORD_CHANGE_REQUIRED);

      const reused = await session
        .post('/auth/staff/password/change', {
          currentPassword: TEST_PASSWORD,
          newPassword: TEST_PASSWORD,
        })
        .expect(400);
      expect(reused.body.error.code).toBe(ErrorCode.PASSWORD_REUSED);
      const wrong = await session
        .post('/auth/staff/password/change', {
          currentPassword: 'not-the-password',
          newPassword: 'a-brand-new-passphrase',
        })
        .expect(400);
      expect(wrong.body.error.code).toBe(ErrorCode.INVALID_CREDENTIALS);
      const short = await session
        .post('/auth/staff/password/change', {
          currentPassword: TEST_PASSWORD,
          newPassword: 'short',
        })
        .expect(400);
      expect(short.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);

      const other = await signIn(app, user.email);
      session.track(
        await session
          .post('/auth/staff/password/change', {
            currentPassword: TEST_PASSWORD,
            newPassword: 'a-brand-new-passphrase',
          })
          .expect(200),
      );
      // This browser got a new session; every other session ended.
      await session.get('/admin/roles').expect(200);
      await other.get('/auth/staff/me').expect(401);

      const [entry] = await auditEntries(db, 'staff_user.update', user.id);
      expect(entry).toMatchObject({ actor_type: 'STAFF', actor_id: user.id });
      expect(entry!.diff).toEqual({
        passwordHash: '[REDACTED]',
        passwordChangeRequired: { before: true, after: false },
      });
    });

    it('seeds the first super admin with a temporary password', async () => {
      const [row] = await db.query(
        `SELECT u.password_change_required, u.status
           FROM staff_users u JOIN staff_user_roles ur ON ur.staff_user_id = u.id
           JOIN roles r ON r.id = ur.role_id
          WHERE u.email = $1 AND r.code = 'SUPER_ADMIN'`,
        [process.env.SEED_SUPERADMIN_EMAIL],
      );
      expect(row).toEqual({ password_change_required: true, status: 'ACTIVE' });
      const session = await signIn(
        app,
        process.env.SEED_SUPERADMIN_EMAIL!,
        process.env.SEED_SUPERADMIN_PASSWORD,
      );
      expect(session.login.body.data.user.passwordChangeRequired).toBe(true);
      expect(session.login.body.data.user.permissions).toContain('audit.export');
      await session.post('/auth/staff/logout').expect(204);
    });
  });

  describe('forgotten passwords', () => {
    it('emails a single-use reset link that ends every session', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const before = await signIn(app, user.email);

      await http.post(`${API}/auth/staff/password/forgot`).send({ email: user.email }).expect(202);
      const job = await lastStaffEmail(app, user.id);
      expect(job.template).toBe('staff-password-reset');

      // The worker renders it in the user's language with a link carrying the token.
      const mock = new MockEmailProvider();
      const processor = new EmailProcessor(
        mock,
        app.get(StaffService),
        app.get(SettingsService),
        app.get(AppConfig),
        app.get(MessageSender),
        app.get(MessageLogService),
        app.get(ClsService),
      );
      await expect(processor.sendStaffEmail(job)).resolves.toMatchObject({ sent: true });
      const email = mock.lastTo(user.email)!;
      expect(email.text).toContain(`/en/admin/reset-password#token=${job.token}`);

      await http
        .post(`${API}/auth/staff/password/reset`)
        .send({ token: job.token, password: 'my-new-long-password' })
        .expect(204);
      await before.get('/auth/staff/me').expect(401);
      await http
        .post(`${API}/auth/staff/login`)
        .send({ email: user.email, password: TEST_PASSWORD })
        .expect(401);
      await signIn(app, user.email, 'my-new-long-password');

      const again = await http
        .post(`${API}/auth/staff/password/reset`)
        .send({ token: job.token, password: 'yet-another-password' })
        .expect(400);
      expect(again.body.error.code).toBe(ErrorCode.LINK_INVALID);

      const [requested] = await auditEntries(db, 'auth.password_reset_requested', user.id);
      expect(requested).toMatchObject({ actor_type: 'GUEST' });
      const [changed] = await auditEntries(db, 'staff_user.update', user.id);
      expect(changed).toMatchObject({ actor_type: 'STAFF', actor_id: user.id });
    });

    it('answers the same for unknown emails and sends nothing', async () => {
      const gone = await createStaff(db, {
        roles: [SystemRole.ADMIN],
        status: StaffUserStatus.DEACTIVATED,
      });
      await http
        .post(`${API}/auth/staff/password/forgot`)
        .send({ email: 'nobody@e2e.test' })
        .expect(202);
      await http.post(`${API}/auth/staff/password/forgot`).send({ email: gone.email }).expect(202);
      expect(await queuedStaffEmails(app, gone.id)).toEqual([]);
    });

    it('only honours the latest link and refuses expired ones', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      await http.post(`${API}/auth/staff/password/forgot`).send({ email: user.email }).expect(202);
      const first = await lastStaffEmail(app, user.id);
      await http.post(`${API}/auth/staff/password/forgot`).send({ email: user.email }).expect(202);
      const second = await lastStaffEmail(app, user.id);
      expect(second.token).not.toBe(first.token);

      await http
        .post(`${API}/auth/staff/password/reset`)
        .send({ token: first.token, password: 'my-new-long-password' })
        .expect(400);
      await db.query(
        `UPDATE auth_tokens SET expires_at = now() - interval '1 minute'
          WHERE subject_id = $1 AND used_at IS NULL`,
        [user.id],
      );
      await http
        .post(`${API}/auth/staff/password/reset`)
        .send({ token: second.token, password: 'my-new-long-password' })
        .expect(400);
    });
  });

  describe('rate limit on sign-in routes', () => {
    let limited: NestExpressApplication;

    beforeAll(async () => {
      limited = await createTestApp({ AUTH_THROTTLE_LIMIT: 3 });
      // Counters live in the shared Redis: start from zero for the auth limiter.
      const redis = limited.get<Redis>(REDIS);
      const keys = await redis.keys('throttle:auth:*');
      if (keys.length) await redis.del(...keys);
    });
    afterAll(async () => {
      await limited.close();
    });

    it('refuses the attempt after AUTH_THROTTLE_LIMIT with 429', async () => {
      const agent = request(limited.getHttpServer());
      const send = () =>
        agent.post(`${API}/auth/staff/password/forgot`).send({ email: 'nobody@e2e.test' });
      const statuses: number[] = [];
      for (let i = 0; i < 4; i += 1) statuses.push((await send()).status);
      expect(statuses.slice(0, 3)).toEqual([202, 202, 202]);
      expect(statuses[3]).toBe(429);
      // Routes without @AuthRateLimit() keep the default limit.
      await agent.get(`${API}/store/settings`).expect(200);
    });
  });
});
