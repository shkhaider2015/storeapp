import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorCode, Permission, SystemRole } from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { createTestApp } from './support/create-test-app';
import { auditEntries, createRole, createStaff, signIn, type StaffSession } from './support/staff';

const COD_FIELDS = [
  'codEnabled',
  'codFee',
  'codMaxOrderValue',
  'codAutoCancelHours',
  'codReviewOrderValue',
];
const SHIPPING_FIELDS = ['defaultShippingFee', 'freeShippingThreshold', 'maxDeliveryAttempts'];
const SHARED_FIELDS = ['returnWindowDays', 'lowStockDefault', 'stageSlaMinutes'];

describe('Admin settings permissions (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let superAdmin: StaffSession;
  let admin: StaffSession;
  let codOnly: StaffSession;
  let codOnlyId: string;

  const version = async (): Promise<number> =>
    ((await db.query(`SELECT version FROM store_settings`)) as [{ version: number }])[0].version;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    superAdmin = await signIn(
      app,
      (await createStaff(db, { roles: [SystemRole.SUPER_ADMIN] })).email,
    );
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    const code = `COD_${Date.now().toString(36).toUpperCase()}`;
    await createRole(db, code, [Permission.COD_RULES]);
    const cod = await createStaff(db, { roles: [code] });
    codOnlyId = cod.id;
    codOnly = await signIn(app, cod.email);
  });
  afterAll(async () => {
    await app.close();
  });

  it('shows each role only the fields it may edit', async () => {
    const cod = (await codOnly.get('/admin/settings').expect(200)).body.data;
    expect(cod.operationalFields).toEqual([...COD_FIELDS, ...SHARED_FIELDS]);
    expect(cod.canEditStore).toBe(false);
    for (const field of COD_FIELDS) expect(cod).toHaveProperty(field);
    for (const field of SHIPPING_FIELDS) expect(cod).not.toHaveProperty(field);
    expect(cod).not.toHaveProperty('brandNameEn');
    expect(cod).not.toHaveProperty('ga4MeasurementId');

    const adm = (await admin.get('/admin/settings').expect(200)).body.data;
    expect(adm.operationalFields.sort()).toEqual(
      [...SHIPPING_FIELDS, ...COD_FIELDS, ...SHARED_FIELDS].sort(),
    );
    expect(adm.canEditStore).toBe(false);
    expect(adm).not.toHaveProperty('brandNameEn');

    const sa = (await superAdmin.get('/admin/settings').expect(200)).body.data;
    expect(sa.canEditStore).toBe(true);
    expect(sa).toHaveProperty('brandNameEn');
    expect(sa).toHaveProperty('currencyCode', 'PKR');
    expect(sa).toHaveProperty('defaultShippingFee');

    const picker = await signIn(app, (await createStaff(db, { roles: [SystemRole.PICKER] })).email);
    await picker.get('/admin/settings').expect(403);
  });

  it('refuses operational fields outside the editor\u2019s permissions, naming them', async () => {
    const res = await codOnly
      .patch('/admin/settings/operational', {
        version: await version(),
        codFee: 4000,
        defaultShippingFee: 100,
      })
      .expect(403);
    expect(res.body.error.code).toBe(ErrorCode.FORBIDDEN);
    expect(res.body.error.details).toEqual([
      { field: 'defaultShippingFee', message: expect.any(String) },
    ]);
  });

  it('saves permitted operational fields and audits the change', async () => {
    const before = (await codOnly.get('/admin/settings').expect(200)).body.data;
    const codFee = before.codFee === 4500 ? 5500 : 4500;
    const res = await codOnly
      .patch('/admin/settings/operational', { version: before.version, codFee })
      .expect(200);
    expect(res.body.data.settings).toMatchObject({ codFee, version: before.version + 1 });
    expect(res.body.data.settings).not.toHaveProperty('defaultShippingFee');

    const [entry] = await auditEntries(db, 'store_settings.update');
    expect(entry).toMatchObject({
      actor_id: codOnlyId,
      diff: { codFee: { before: before.codFee, after: codFee } },
    });

    const stale = await codOnly
      .patch('/admin/settings/operational', { version: before.version, codFee: 1 })
      .expect(409);
    expect(stale.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
  });

  it('accepts stage SLA minutes only for order statuses that have a stage timer', async () => {
    for (const stageSlaMinutes of [
      { DELIVERED: 60 }, // a final status has no SLA
      { NOT_A_STATUS: 60 },
      { PICKING: 0 },
      { PICKING: 1.5 },
      { PICKING: null },
    ]) {
      const res = await admin
        .patch('/admin/settings/operational', { version: await version(), stageSlaMinutes })
        .expect(400);
      expect(res.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(res.body.error.details).toEqual([
        expect.objectContaining({ field: 'stageSlaMinutes', rules: ['isStageSlaMinutes'] }),
      ]);
    }

    const before = (await admin.get('/admin/settings').expect(200)).body.data;
    const minutes = before.stageSlaMinutes?.PICKING === 45 ? 50 : 45;
    const saved = await admin
      .patch('/admin/settings/operational', {
        version: before.version,
        stageSlaMinutes: { ...before.stageSlaMinutes, PICKING: minutes },
      })
      .expect(200);
    expect(saved.body.data.settings.stageSlaMinutes).toMatchObject({ PICKING: minutes });
  });

  it('keeps store fields for SUPER_ADMIN', async () => {
    const forbidden = await admin
      .patch('/admin/settings/store', { version: await version(), brandNameEn: 'Hijack' })
      .expect(403);
    expect(forbidden.body.error.code).toBe(ErrorCode.FORBIDDEN);
    // Store fields are not accepted on the operational route either.
    await admin
      .patch('/admin/settings/operational', { version: await version(), brandNameEn: 'Hijack' })
      .expect(400);

    const current = (await superAdmin.get('/admin/settings').expect(200)).body.data;
    const renamed = await superAdmin
      .patch('/admin/settings/store', { version: current.version, brandNameEn: 'Renamed store' })
      .expect(200);
    expect(renamed.body.data.settings.brandNameEn).toBe('Renamed store');
    await superAdmin
      .patch('/admin/settings/store', {
        version: renamed.body.data.settings.version,
        brandNameEn: current.brandNameEn,
      })
      .expect(200);
  });
});
