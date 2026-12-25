import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ErrorCode, Permission, StaffUserStatus, SystemRole } from '@storeapp/shared';
import type Redis from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import { createTestApp } from './support/create-test-app';
import {
  API,
  auditEntries,
  createRole,
  createStaff,
  lastStaffEmail,
  roleId,
  signIn,
  type StaffSession,
  TEST_PASSWORD,
  uniqueEmail,
} from './support/staff';

describe('Staff, roles and permissions (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let http: ReturnType<typeof request>;
  let superAdmin: StaffSession;
  let superAdminId: string;
  let roles: Record<string, string>;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    http = request(app.getHttpServer());
    const sa = await createStaff(db, { roles: [SystemRole.SUPER_ADMIN], fullName: 'Suite SA' });
    superAdminId = sa.id;
    superAdmin = await signIn(app, sa.email);
    roles = {};
    for (const code of Object.values(SystemRole)) roles[code] = await roleId(db, code);
  });
  afterAll(async () => {
    await app.close();
  });

  describe('permission guards (Phase 3 "done when")', () => {
    it('rejects staff without the permission, and anonymous callers', async () => {
      const picker = await signIn(
        app,
        (await createStaff(db, { roles: [SystemRole.PICKER] })).email,
      );
      const admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);

      for (const path of [
        '/admin/staff',
        '/admin/roles',
        '/admin/permissions',
        '/admin/audit-logs',
      ]) {
        expect((await picker.get(path).expect(403)).body.error.code).toBe(ErrorCode.FORBIDDEN);
        // ADMIN holds every operational permission, but these are SUPER_ADMIN only.
        expect((await admin.get(path).expect(403)).body.error.code).toBe(ErrorCode.FORBIDDEN);
        expect((await http.get(`${API}${path}`).expect(401)).body.error.code).toBe(
          ErrorCode.UNAUTHENTICATED,
        );
      }
      await admin
        .post('/admin/staff', { fullName: 'X', email: uniqueEmail(), roleIds: [roles.PICKER] })
        .expect(403);
      await superAdmin.get('/admin/staff').expect(200);
    });

    it('refuses an /admin route that has no permission policy, even for a super admin', async () => {
      const res = await superAdmin.get('/admin/e2e-unguarded').expect(403);
      expect(res.body.error.code).toBe(ErrorCode.FORBIDDEN);
      expect(JSON.stringify(res.body)).not.toContain('leaked');
    });

    it('documents a permission policy and staff auth on every admin endpoint', () => {
      const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
      const adminOps = Object.entries(doc.paths)
        .filter(([path]) => path.startsWith('/api/v1/admin/') && !path.includes('e2e-unguarded'))
        .flatMap(([path, item]) =>
          Object.entries(item as Record<string, Record<string, unknown>>).map(([method, op]) => ({
            route: `${method.toUpperCase()} ${path}`,
            op,
          })),
        );
      expect(adminOps.length).toBeGreaterThan(15);
      const missing = adminOps
        .filter(({ op }) => !op['x-permissions'] || !(op.security as unknown[] | undefined)?.length)
        .map(({ route }) => route);
      expect(missing).toEqual([]);
    });
  });

  describe('invites', () => {
    it('invites a staff user who sets a password through the emailed link', async () => {
      const email = uniqueEmail('invitee');
      const res = await superAdmin
        .post('/admin/staff', {
          fullName: '  Ayesha Khan ',
          email: email.toUpperCase(),
          phoneE164: '+923001234567',
          preferredLocale: 'ur',
          roleIds: [roles.PICKER, roles.PACKER],
        })
        .expect(201);
      const invited = res.body.data;
      expect(invited).toMatchObject({
        fullName: 'Ayesha Khan',
        email,
        status: StaffUserStatus.INVITED,
        preferredLocale: 'ur',
        roles: [
          expect.objectContaining({ code: 'PACKER' }),
          expect.objectContaining({ code: 'PICKER' }),
        ],
      });

      // Audited centrally: the account and each role assignment.
      const [created] = await auditEntries(db, 'staff_user.create', invited.id);
      expect(created).toMatchObject({ actor_id: superAdminId });
      expect((created!.after as Record<string, unknown>).passwordHash).toBe('[REDACTED]');
      const assignments = await db.query(
        `SELECT * FROM audit_logs WHERE action = 'staff_user_role.create' AND entity_id LIKE $1`,
        [`${invited.id}:%`],
      );
      expect(assignments).toHaveLength(2);

      // No password yet: sign-in fails.
      await http
        .post(`${API}/auth/staff/login`)
        .send({ email, password: TEST_PASSWORD })
        .expect(401);

      const job = await lastStaffEmail(app, invited.id);
      expect(job.template).toBe('staff-invite');
      await http
        .post(`${API}/auth/staff/accept-invite`)
        .send({ token: job.token, password: 'my-first-password' })
        .expect(204);

      const session = await signIn(app, email, 'my-first-password');
      expect(session.login.body.data.user.status).toBe(StaffUserStatus.ACTIVE);
      const [history] = await db.query(
        `SELECT * FROM status_history WHERE entity_type = 'STAFF_USER' AND entity_id = $1`,
        [invited.id],
      );
      expect(history).toMatchObject({
        from_status: 'INVITED',
        to_status: 'ACTIVE',
        event: 'ACCEPT_INVITE',
        actor_type: 'STAFF',
        actor_id: invited.id,
      });

      const reuse = await http
        .post(`${API}/auth/staff/accept-invite`)
        .send({ token: job.token, password: 'another-password' })
        .expect(400);
      expect(reuse.body.error.code).toBe(ErrorCode.LINK_INVALID);
      // A reset token cannot accept an invite either.
      await http
        .post(`${API}/auth/staff/accept-invite`)
        .send({ token: 'x'.repeat(43), password: 'another-password' })
        .expect(400);
    });

    it('refuses a duplicate email (case-insensitive) and unknown roles', async () => {
      const existing = await createStaff(db, { roles: [SystemRole.PICKER] });
      const dup = await superAdmin
        .post('/admin/staff', {
          fullName: 'Dup',
          email: existing.email.toUpperCase(),
          roleIds: [roles.PICKER],
        })
        .expect(409);
      expect(dup.body.error.code).toBe(ErrorCode.CONFLICT);
      const bad = await superAdmin
        .post('/admin/staff', {
          fullName: 'Bad',
          email: uniqueEmail(),
          roleIds: ['01890000-0000-7000-8000-000000000000'],
        })
        .expect(400);
      expect(bad.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      await superAdmin
        .post('/admin/staff', { fullName: 'No roles', email: uniqueEmail(), roleIds: [] })
        .expect(400);
    });

    it('re-sends an invite, or a reset link to active staff, and audits the request', async () => {
      const pending = await createStaff(db, {
        roles: [SystemRole.PICKER],
        status: StaffUserStatus.INVITED,
        password: null,
      });
      await superAdmin.post(`/admin/staff/${pending.id}/reset-password`).expect(202);
      expect((await lastStaffEmail(app, pending.id)).template).toBe('staff-invite');

      const active = await createStaff(db, { roles: [SystemRole.PICKER] });
      await superAdmin.post(`/admin/staff/${active.id}/reset-password`).expect(202);
      expect((await lastStaffEmail(app, active.id)).template).toBe('staff-password-reset');
      const [entry] = await auditEntries(db, 'staff_user.access_link_sent', active.id);
      expect(entry).toMatchObject({ actor_id: superAdminId });
    });
  });

  describe('deactivation (Phase 3 "done when")', () => {
    it('kills access immediately: current tokens, refresh and sign-in all stop working', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const session = await signIn(app, user.email);
      const other = await signIn(app, user.email);
      await session.get('/admin/settings').expect(200);

      const res = await superAdmin.post(`/admin/staff/${user.id}/deactivate`).expect(200);
      expect(res.body.data.status).toBe(StaffUserStatus.DEACTIVATED);

      // The very next request with the still-unexpired access token is refused.
      const after = await session.get('/admin/settings').expect(401);
      expect(after.body.error.code).toBe(ErrorCode.SESSION_EXPIRED);
      await other.get('/auth/staff/me').expect(401);
      await session.post('/auth/staff/refresh').expect(401);
      await http
        .post(`${API}/auth/staff/login`)
        .send({ email: user.email, password: TEST_PASSWORD })
        .expect(401);

      const [entry] = await auditEntries(db, 'staff_user.status_change', user.id);
      expect(entry).toMatchObject({
        actor_type: 'STAFF',
        actor_id: superAdminId,
        diff: { status: { before: 'ACTIVE', after: 'DEACTIVATED' } },
      });
    });

    it('still refuses the old token when the session store missed the revocation', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const session = await signIn(app, user.email);
      // Simulate a failed session revocation: only the database change happens.
      await db.query(
        `UPDATE staff_users SET status = 'DEACTIVATED', perms_version = perms_version + 1 WHERE id = $1`,
        [user.id],
      );
      await app.get<Redis>(REDIS).del(`staff:access:${user.id}`);
      await session.get('/auth/staff/me').expect(401);
    });

    it('reactivates staff, back to INVITED for someone who never set a password', async () => {
      const user = await createStaff(db, { roles: [SystemRole.PICKER] });
      await superAdmin.post(`/admin/staff/${user.id}/deactivate`).expect(200);
      const back = await superAdmin.post(`/admin/staff/${user.id}/reactivate`).expect(200);
      expect(back.body.data.status).toBe(StaffUserStatus.ACTIVE);
      await signIn(app, user.email);

      const invitee = await createStaff(db, {
        roles: [SystemRole.PICKER],
        status: StaffUserStatus.INVITED,
        password: null,
      });
      await superAdmin.post(`/admin/staff/${invitee.id}/deactivate`).expect(200);
      const again = await superAdmin.post(`/admin/staff/${invitee.id}/reactivate`).expect(200);
      expect(again.body.data.status).toBe(StaffUserStatus.INVITED);

      const invalid = await superAdmin.post(`/admin/staff/${user.id}/reactivate`).expect(409);
      expect(invalid.body.error.code).toBe(ErrorCode.INVALID_STATUS_TRANSITION);
    });

    it('does not let staff deactivate themselves or change their own roles', async () => {
      const self = await superAdmin.post(`/admin/staff/${superAdminId}/deactivate`).expect(403);
      expect(self.body.error.code).toBe(ErrorCode.SELF_ACTION_FORBIDDEN);
      const [{ version }] = await db.query(`SELECT version FROM staff_users WHERE id = $1`, [
        superAdminId,
      ]);
      const roleChange = await superAdmin
        .patch(`/admin/staff/${superAdminId}`, { version, roleIds: [roles.ADMIN] })
        .expect(403);
      expect(roleChange.body.error.code).toBe(ErrorCode.SELF_ACTION_FORBIDDEN);
      // Their own profile is fine.
      await superAdmin
        .patch(`/admin/staff/${superAdminId}`, { version, fullName: 'Suite SA' })
        .expect(200);
    });

    it('keeps at least one active super admin when two deactivate each other at once', async () => {
      const x = await createStaff(db, { roles: [SystemRole.SUPER_ADMIN] });
      const y = await createStaff(db, { roles: [SystemRole.SUPER_ADMIN] });
      const sx = await signIn(app, x.email);
      const sy = await signIn(app, y.email);
      // Leave x and y as the only active super admins for this test.
      const others = (
        await db.query(
          `SELECT u.id FROM staff_users u JOIN staff_user_roles ur ON ur.staff_user_id = u.id
             JOIN roles r ON r.id = ur.role_id
            WHERE r.code = 'SUPER_ADMIN' AND u.status = 'ACTIVE' AND u.id NOT IN ($1, $2)`,
          [x.id, y.id],
        )
      ).map((r: { id: string }) => r.id);
      await db.query(`UPDATE staff_users SET status = 'DEACTIVATED' WHERE id = ANY($1::uuid[])`, [
        others,
      ]);
      try {
        const [a, b] = await Promise.all([
          sx.post(`/admin/staff/${y.id}/deactivate`),
          sy.post(`/admin/staff/${x.id}/deactivate`),
        ]);
        expect([a.status, b.status].sort()).toEqual([200, 409]);
        expect([a, b].find((r) => r.status === 409)!.body.error.code).toBe(
          ErrorCode.LAST_SUPER_ADMIN,
        );
        const [{ n }] = await db.query(
          `SELECT count(*)::int AS n FROM staff_users WHERE id IN ($1, $2) AND status = 'ACTIVE'`,
          [x.id, y.id],
        );
        expect(n).toBe(1);
      } finally {
        await db.query(`UPDATE staff_users SET status = 'ACTIVE' WHERE id = ANY($1::uuid[])`, [
          others,
        ]);
        await db.query(`UPDATE staff_users SET status = 'DEACTIVATED' WHERE id IN ($1, $2)`, [
          x.id,
          y.id,
        ]);
      }
    });
  });

  describe('role changes take effect immediately', () => {
    it('ends sessions when a user\u2019s roles change', async () => {
      const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
      const session = await signIn(app, user.email);
      await session.get('/admin/settings').expect(200);

      const [{ version }] = await db.query(`SELECT version FROM staff_users WHERE id = $1`, [
        user.id,
      ]);
      const res = await superAdmin
        .patch(`/admin/staff/${user.id}`, { version, roleIds: [roles.PICKER] })
        .expect(200);
      expect(res.body.data.roles.map((r: { code: string }) => r.code)).toEqual(['PICKER']);

      await session.get('/admin/settings').expect(401);
      const again = await signIn(app, user.email);
      await again.get('/admin/settings').expect(403);
      expect(again.login.body.data.user.permissions.sort()).toEqual([
        'fulfillment.pick',
        'inventory.view',
      ]);

      const removed = await db.query(
        `SELECT * FROM audit_logs WHERE action = 'staff_user_role.delete' AND entity_id = $1`,
        [`${user.id}:${roles.ADMIN}`],
      );
      expect(removed).toHaveLength(1);
    });

    it('applies role permission edits to holders on their next request', async () => {
      const code = `SHIP_${Date.now().toString(36).toUpperCase()}`;
      const id = await createRole(db, code, [Permission.SHIPPING_MANAGE]);
      const user = await createStaff(db, { roles: [code] });
      const session = await signIn(app, user.email);
      await session.get('/admin/settings').expect(200);

      const role = (await superAdmin.get(`/admin/roles/${id}`).expect(200)).body.data;
      const updated = await superAdmin
        .patch(`/admin/roles/${id}`, {
          version: role.version,
          permissions: [Permission.COUPONS_MANAGE],
        })
        .expect(200);
      expect(updated.body.data.permissions).toEqual([Permission.COUPONS_MANAGE]);
      expect(updated.body.data.version).toBeGreaterThan(role.version);

      // The old access token carries the old perms_version.
      const stale = await session.get('/admin/settings').expect(401);
      expect(stale.body.error.code).toBe(ErrorCode.SESSION_EXPIRED);
      // The session itself survives: a refresh brings the new permissions.
      await session.post('/auth/staff/refresh').expect(200);
      await session.get('/admin/settings').expect(403);
      expect((await session.get('/auth/staff/me').expect(200)).body.data.permissions).toEqual([
        Permission.COUPONS_MANAGE,
      ]);

      const grants = await db.query(
        `SELECT action FROM audit_logs WHERE entity_type = 'role_permission' AND entity_id LIKE $1 ORDER BY id`,
        [`${id}:%`],
      );
      expect(grants.map((g: { action: string }) => g.action)).toEqual([
        'role_permission.delete',
        'role_permission.create',
      ]);
    });

    it('rejects a stale version with VERSION_CONFLICT', async () => {
      const user = await createStaff(db, { roles: [SystemRole.PICKER] });
      const res = await superAdmin
        .patch(`/admin/staff/${user.id}`, { version: 99, fullName: 'Late' })
        .expect(409);
      expect(res.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
    });
  });

  describe('roles', () => {
    it('lists roles; SUPER_ADMIN shows every permission and cannot be edited', async () => {
      const list = (await superAdmin.get('/admin/roles').expect(200)).body.data as {
        code: string;
        permissions: string[];
        editable: boolean;
        deletable: boolean;
      }[];
      const sa = list.find((r) => r.code === 'SUPER_ADMIN')!;
      expect(sa).toMatchObject({ editable: false, deletable: false });
      expect(sa.permissions).toContain('staff.manage');
      expect(list.find((r) => r.code === 'PICKER')!.permissions.sort()).toEqual([
        'fulfillment.pick',
        'inventory.view',
      ]);

      const role = (await superAdmin.get(`/admin/roles/${roles.SUPER_ADMIN}`)).body.data;
      const res = await superAdmin
        .patch(`/admin/roles/${roles.SUPER_ADMIN}`, { version: role.version, name: 'Owner' })
        .expect(409);
      expect(res.body.error.code).toBe(ErrorCode.ROLE_NOT_EDITABLE);
    });

    it('creates, edits and deletes a custom role', async () => {
      const code = `LEAD_${Date.now().toString(36).toUpperCase()}`;
      const created = await superAdmin
        .post('/admin/roles', {
          code,
          name: 'Warehouse lead',
          permissions: [Permission.FULFILLMENT_PICK, Permission.FULFILLMENT_VERIFY],
        })
        .expect(201);
      const role = created.body.data;
      expect(role).toMatchObject({
        code,
        isSystem: false,
        editable: true,
        deletable: true,
        staffCount: 0,
      });

      const dup = await superAdmin
        .post('/admin/roles', { code, name: 'Again', permissions: [] })
        .expect(409);
      expect(dup.body.error.code).toBe(ErrorCode.CONFLICT);

      await superAdmin.delete(`/admin/roles/${role.id}?version=${role.version + 5}`).expect(409);
      await superAdmin.delete(`/admin/roles/${role.id}?version=${role.version}`).expect(204);
      await superAdmin.get(`/admin/roles/${role.id}`).expect(404);
      const [deleted] = await auditEntries(db, 'role.delete', role.id);
      expect(deleted).toMatchObject({ actor_id: superAdminId });
    });

    it('never grants SUPER_ADMIN-only or unknown permissions', async () => {
      const forbidden = await superAdmin
        .post('/admin/roles', {
          code: 'SNEAKY',
          name: 'Sneaky',
          permissions: [Permission.STAFF_MANAGE],
        })
        .expect(400);
      expect(forbidden.body.error.code).toBe(ErrorCode.PERMISSION_NOT_GRANTABLE);

      const admin = (await superAdmin.get(`/admin/roles/${roles.ADMIN}`)).body.data;
      const escalate = await superAdmin
        .patch(`/admin/roles/${roles.ADMIN}`, {
          version: admin.version,
          permissions: [...admin.permissions, Permission.AUDIT_VIEW],
        })
        .expect(400);
      expect(escalate.body.error.code).toBe(ErrorCode.PERMISSION_NOT_GRANTABLE);

      const unknown = await superAdmin
        .post('/admin/roles', {
          code: 'UNKNOWN_P',
          name: 'Unknown',
          permissions: ['orders.delete_all'],
        })
        .expect(400);
      expect(unknown.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      const badCode = await superAdmin
        .post('/admin/roles', { code: 'lower-case', name: 'Bad', permissions: [] })
        .expect(400);
      expect(badCode.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it('refuses to delete system roles and roles still held by someone', async () => {
      const picker = (await superAdmin.get(`/admin/roles/${roles.PICKER}`)).body.data;
      const system = await superAdmin
        .delete(`/admin/roles/${roles.PICKER}?version=${picker.version}`)
        .expect(409);
      expect(system.body.error.code).toBe(ErrorCode.ROLE_NOT_EDITABLE);

      const code = `HELD_${Date.now().toString(36).toUpperCase()}`;
      const id = await createRole(db, code, [Permission.CATALOG_VIEW]);
      await createStaff(db, { roles: [code] });
      const held = await superAdmin.delete(`/admin/roles/${id}?version=1`).expect(409);
      expect(held.body.error.code).toBe(ErrorCode.ROLE_IN_USE);
    });

    it('serves the permission catalogue', async () => {
      const res = await superAdmin.get('/admin/permissions').expect(200);
      const staffManage = res.body.data.find((p: { code: string }) => p.code === 'staff.manage');
      expect(staffManage).toMatchObject({ group: 'super_admin', superAdminOnly: true });
      expect(res.body.data.length).toBeGreaterThan(40);
    });
  });

  describe('staff list', () => {
    it('filters by search, status and role, with page metadata', async () => {
      const name = `Zubair ${Date.now().toString(36)}`;
      const user = await createStaff(db, { roles: [SystemRole.VERIFIER], fullName: name });
      const res = await superAdmin
        .get(
          `/admin/staff?search=${encodeURIComponent(name)}&status=ACTIVE&roleId=${roles.VERIFIER}&pageSize=5`,
        )
        .expect(200);
      expect(res.body.meta).toEqual({ page: 1, pageSize: 5, total: 1 });
      expect(res.body.data[0]).toMatchObject({ id: user.id, fullName: name });
      expect(res.body.data[0]).not.toHaveProperty('passwordHash');

      const wildcard = await superAdmin.get('/admin/staff?search=%25').expect(200);
      expect(wildcard.body.meta.total).toBe(0);
      await superAdmin.get('/admin/staff?pageSize=1000').expect(400);
      await superAdmin.get(`/admin/staff/${user.id}`).expect(200);
      await superAdmin.get('/admin/staff/not-a-uuid').expect(400);
    });
  });
});
