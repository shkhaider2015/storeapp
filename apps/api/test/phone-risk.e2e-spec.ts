import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorCode, SystemRole } from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { uuidv7 } from '../src/core/database/uuid';
import { type PhoneRiskProfileDto } from '../src/modules/cod/dto/phone-risk.dto';
import { unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { uniquePhone } from './support/customers';
import { createRole, createStaff, signIn, type StaffSession } from './support/staff';

const URL = '/admin/risk/phones';

describe('Phone numbers and COD (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: StaffSession;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
  });
  afterAll(() => app.close());

  /** A number with a history of `delivered` and `refused` parcels. */
  const withHistory = async (delivered: number, refused: number): Promise<string> => {
    const phone = uniquePhone();
    await db.query(
      `INSERT INTO phone_risk_profiles (id, phone_e164, cod_orders, delivered, refused)
       VALUES ($1, $2, $3::int, $4::int, $5::int)`,
      [uuidv7(), phone, delivered + refused, delivered, refused],
    );
    return phone;
  };
  const phones = (body: unknown) =>
    (body as { data: PhoneRiskProfileDto[] }).data.map((profile) => profile.phone);

  it('needs risk.manage', async () => {
    const code = unique('NO_RISK_').toUpperCase();
    await createRole(db, code, ['orders.view']);
    const other = await signIn(app, (await createStaff(db, { roles: [code] })).email);
    const phone = uniquePhone();
    await other.get(URL).expect(403);
    await other.post(`${URL}/search`, { phone }).expect(403);
    await other.put(URL, { phone, status: 'BLOCKED', reason: 'No' }).expect(403);
  });

  it('blocks a number that never ordered, says who did it, and clears it again', async () => {
    const phone = uniquePhone();
    expect((await admin.post(`${URL}/search`, { phone }).expect(200)).body.data).toEqual([]);

    const blocked = await admin
      .put(URL, { phone, status: 'BLOCKED', reason: 'Refused at the door' })
      .expect(200);
    expect(blocked.body.data).toMatchObject({
      phone,
      status: 'BLOCKED',
      reason: 'Refused at the door',
      statusSetBy: expect.any(String),
      codOrders: 0,
      refusalPercent: 0,
    });
    expect(phones((await admin.post(`${URL}/search`, { phone }).expect(200)).body)).toEqual([
      phone,
    ]);

    const cleared = await admin.put(URL, { phone, status: 'NORMAL' }).expect(200);
    expect(cleared.body.data).toMatchObject({ status: 'NORMAL', reason: null });
  });

  it('wants a reason to flag or block, and a real mobile number', async () => {
    for (const status of ['FLAGGED', 'BLOCKED']) {
      const res = await admin.put(URL, { phone: uniquePhone(), status }).expect(400);
      expect(res.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
    }
    await admin.put(URL, { phone: '12345', status: 'NORMAL' }).expect(400);
  });

  it('filters by status and by the share of refused parcels', async () => {
    const bad = await withHistory(1, 3);
    const good = await withHistory(9, 1);
    await admin.put(URL, { phone: good, status: 'FLAGGED', reason: 'Asked us to' }).expect(200);

    const refusers = await admin.get(`${URL}?minRefusalPercent=75&pageSize=100`).expect(200);
    expect(phones(refusers.body)).toContain(bad);
    expect(phones(refusers.body)).not.toContain(good);
    expect(
      (refusers.body.data as PhoneRiskProfileDto[]).find(({ phone }) => phone === bad),
    ).toMatchObject({ codOrders: 4, refused: 3, refusalPercent: 75 });

    const flagged = await admin.get(`${URL}?status=FLAGGED&pageSize=100`).expect(200);
    expect(phones(flagged.body)).toContain(good);
    expect(phones(flagged.body)).not.toContain(bad);
  });

  it('audits the change without the whole number', async () => {
    const phone = uniquePhone();
    await admin.put(URL, { phone, status: 'FLAGGED', reason: 'Odd address' }).expect(200);
    const rows: { id: string }[] = await db.query(
      'SELECT id FROM phone_risk_profiles WHERE phone_e164 = $1',
      [phone],
    );
    const entries: object[] = await db.query('SELECT * FROM audit_logs WHERE entity_id = $1', [
      rows[0]!.id,
    ]);
    expect(entries.length).toBeGreaterThan(0);
    expect(JSON.stringify(entries)).not.toContain(phone);
  });
});
