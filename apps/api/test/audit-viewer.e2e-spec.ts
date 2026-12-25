import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorCode, SystemRole } from '@storeapp/shared';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './support/create-test-app';
import { API, auditEntries, createStaff, signIn, type StaffSession } from './support/staff';

interface Summary {
  id: string;
  createdAt: string;
  action: string;
  actorId: string | null;
  actorName: string | null;
  actorRoles: string[];
  entityId: string | null;
}

describe('Audit log viewer (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let superAdmin: StaffSession;
  let superAdminId: string;
  let subjectId: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    const sa = await createStaff(db, { roles: [SystemRole.SUPER_ADMIN], fullName: 'Audit Reader' });
    superAdminId = sa.id;
    superAdmin = await signIn(app, sa.email);

    // History about one staff member: renamed once by a super admin whose name is a
    // spreadsheet formula, then twice by the reader. Fixtures are SQL, so no create entry.
    const formula = await createStaff(db, {
      roles: [SystemRole.SUPER_ADMIN],
      fullName: '=HYPERLINK("http://x")',
    });
    const formulaSession = await signIn(app, formula.email);
    subjectId = (await createStaff(db, { roles: [SystemRole.PICKER] })).id;
    const rename = async (session: StaffSession, fullName: string) => {
      const current = (await session.get(`/admin/staff/${subjectId}`).expect(200)).body.data;
      await session
        .patch(`/admin/staff/${subjectId}`, { version: current.version, fullName })
        .expect(200);
    };
    await rename(formulaSession, 'First rename');
    await rename(superAdmin, 'Second rename');
    await rename(superAdmin, 'Third rename');
  });
  afterAll(async () => {
    await app.close();
  });

  it('is for SUPER_ADMIN only', async () => {
    const admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    await admin.get('/admin/audit-logs').expect(403);
    await admin.get('/admin/audit-logs/export').expect(403);
    await request(app.getHttpServer()).get(`${API}/admin/audit-logs`).expect(401);
  });

  it('lists entries newest first with the actor\u2019s name, filtered', async () => {
    const res = await superAdmin
      .get(`/admin/audit-logs?entityType=staff_user&entityId=${subjectId}&action=staff_user.update`)
      .expect(200);
    const rows = res.body.data as Summary[];
    expect(rows).toHaveLength(3);
    expect(res.body.meta).toEqual({ nextCursor: null });
    const times = rows.map((r) => Date.parse(r.createdAt));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(rows[0]).toMatchObject({
      actorId: superAdminId,
      actorName: 'Audit Reader',
      actorRoles: ['SUPER_ADMIN'],
      entityId: subjectId,
    });

    const byActor = await superAdmin
      .get(`/admin/audit-logs?actorId=${superAdminId}&action=auth.login`)
      .expect(200);
    expect(byActor.body.data).toHaveLength(1);

    const future = new Date(Date.now() + 86_400_000).toISOString();
    const empty = await superAdmin.get(`/admin/audit-logs?from=${future}`).expect(200);
    expect(empty.body.data).toEqual([]);
  });

  it('pages with a cursor without gaps or repeats', async () => {
    const base = `/admin/audit-logs?entityType=staff_user&entityId=${subjectId}`;
    const all = (await superAdmin.get(base).expect(200)).body.data as Summary[];
    expect(all).toHaveLength(3);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: request.Response = await superAdmin
        .get(`${base}&limit=2${cursor ? `&cursor=${cursor}` : ''}`)
        .expect(200);
      seen.push(...(page.body.data as Summary[]).map((r) => r.id));
      cursor = page.body.meta.nextCursor;
    } while (cursor);
    expect(seen).toEqual(all.map((r) => r.id));
  });

  it('rejects a cursor or limit it did not issue', async () => {
    for (const cursor of ['nonsense', Buffer.from('{"t":"x","id":"1"}').toString('base64url')]) {
      const res = await superAdmin.get(`/admin/audit-logs?cursor=${cursor}`).expect(400);
      expect(res.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
    }
    await superAdmin.get('/admin/audit-logs?limit=500').expect(400);
    await superAdmin.get('/admin/audit-logs/abc').expect(400);
    await superAdmin.get('/admin/audit-logs/999999999999').expect(404);
  });

  it('shows one entry with its diff, secrets redacted', async () => {
    const [rename] = await auditEntries(db, 'staff_user.update', subjectId);
    const detail = (await superAdmin.get(`/admin/audit-logs/${String(rename!.id)}`).expect(200))
      .body.data;
    expect(detail.diff.fullName).toEqual({ before: 'Second rename', after: 'Third rename' });
    expect(detail.after.passwordHash).toBe('[REDACTED]');
    expect(detail.after.email).toBeDefined();
    expect(detail).toHaveProperty('metadata');
  });

  it('exports CSV with both time zones, defuses formulas, and audits the export', async () => {
    const res = await superAdmin
      .get(`/admin/audit-logs/export?entityType=staff_user&entityId=${subjectId}`)
      .buffer(true)
      .parse((r, done) => {
        let text = '';
        r.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
        r.on('end', () => done(null, text));
      })
      .expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="audit-logs-/);
    expect(res.headers['cache-control']).toBe('no-store');

    const lines = (res.body as string).trim().split(/\r?\n/);
    expect(lines[0]).toBe(
      'id,created_at_utc,created_at_karachi,actor_type,actor_id,actor_name,actor_roles,action,entity_type,entity_id,ip,request_id,diff',
    );
    expect(lines).toHaveLength(4);
    // No cell may start with a formula character; the formula name is quoted and prefixed.
    for (const line of lines) expect(line).not.toMatch(/(^|,)[=+@-]/);
    const oldest = lines[3]!;
    expect(oldest).toContain(`"'=HYPERLINK(""http://x"")"`);

    // The UTC and Karachi (UTC+5, no DST) columns describe the same instant.
    const [, utc, karachi] = lines[1]!.split(',');
    expect(Math.floor(Date.parse(utc!) / 1000) * 1000 + 5 * 3_600_000).toBe(
      Date.parse(`${karachi!.replace(' ', 'T')}Z`),
    );

    const [exported] = await auditEntries(db, 'audit.export');
    expect(exported).toMatchObject({ actor_id: superAdminId });
  });
});
