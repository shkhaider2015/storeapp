import { getQueueToken } from '@nestjs/bullmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { CourierCode, ErrorCode, Serviceability, SystemRole } from '@storeapp/shared';
import type { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { QueueName } from '../src/core/queues/queue-names';
import { type CourierDto, type CoverageRowDto } from '../src/modules/couriers/dto/courier.dto';
import { CourierCoverageService } from '../src/modules/couriers/services/courier-coverage.service';
import { courierIdOf, mockCourier } from './support/admin-orders';
import { unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { cityId } from './support/orders';
import { auditEntries, createRole, createStaff, signIn, type StaffSession } from './support/staff';

describe('Couriers and the cities they serve (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: StaffSession;
  let mock: string;
  let lahore: string;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    mock = await courierIdOf(db);
    lahore = await cityId(app, 'Lahore');
  });
  afterEach(() => {
    mockCourier(app).cities = null;
    mockCourier(app).unreachable = false;
  });
  afterAll(() => app.close());

  const coverage = async (query = '') =>
    (await admin.get(`/admin/couriers/${mock}/coverage?pageSize=100${query}`).expect(200)).body
      .data as CoverageRowDto[];
  const rowOf = async (city: string) =>
    (await coverage(`&search=${encodeURIComponent(city)}`)).find((r) => r.city.nameEn === city)!;
  const sync = () => app.get(CourierCoverageService).sync(mock);

  it('lists the seeded couriers; only the mock one can be used', async () => {
    const res = await admin.get('/admin/couriers').expect(200);
    const couriers = res.body.data as CourierDto[];
    expect(couriers.map((c) => [c.code, c.available])).toEqual([
      [CourierCode.MOCK, true],
      [CourierCode.POSTEX, false],
      [CourierCode.TCS, false],
    ]);
    expect(couriers.find((c) => c.code === CourierCode.POSTEX)).toMatchObject({
      isActive: false,
      configured: false,
    });
  });

  it('needs couriers.coverage for the coverage', async () => {
    const code = unique('NO_COVERAGE_').toUpperCase();
    await createRole(db, code, ['orders.view']);
    const other = await signIn(app, (await createStaff(db, { roles: [code] })).email);
    await other.get('/admin/couriers').expect(403);
    await other.get(`/admin/couriers/${mock}/coverage`).expect(403);
    await other.put(`/admin/couriers/${mock}/coverage/${lahore}`, { override: null }).expect(403);
    await other.post(`/admin/couriers/${mock}/coverage/sync`).expect(403);
  });

  it('records which of our cities are on the courier list, by name or alias', async () => {
    mockCourier(app).cities = [
      { code: 'L1', name: 'LAHORE', codAvailable: true },
      { code: 'D1', name: 'D.G. Khan', codAvailable: false },
      { code: 'X1', name: 'Atlantis', codAvailable: true },
    ];
    const result = await sync();
    expect(result).toEqual({ listed: 3, served: 2, unmatched: ['Atlantis'] });
    expect(await rowOf('Lahore')).toMatchObject({
      courierCityName: 'LAHORE',
      apiServiceable: true,
      apiCodAvailable: true,
      prepaid: Serviceability.SERVED,
      cod: Serviceability.SERVED,
      lastSyncedAt: expect.any(String),
    });
    expect(await rowOf('Dera Ghazi Khan')).toMatchObject({
      prepaid: Serviceability.SERVED,
      cod: Serviceability.COD_NOT_AVAILABLE,
    });
    expect(await rowOf('Karachi')).toMatchObject({
      apiServiceable: false,
      prepaid: Serviceability.NOT_SERVED,
    });

    // A city dropped from the list is not served any more.
    mockCourier(app).cities = [{ code: 'D1', name: 'DG Khan', codAvailable: true }];
    await sync();
    expect((await rowOf('Lahore')).apiServiceable).toBe(false);
    expect((await rowOf('Dera Ghazi Khan')).cod).toBe(Serviceability.SERVED);
  });

  it('lets staff block or allow a city whatever the list says, with a reason, and audits it', async () => {
    mockCourier(app).cities = [{ code: 'L1', name: 'Lahore', codAvailable: true }];
    await sync();
    const url = `/admin/couriers/${mock}/coverage/${lahore}`;
    const noReason = await admin.put(url, { override: 'BLOCK' }).expect(400);
    expect(noReason.body.error.details[0].field).toBe('reason');

    const blocked = await admin.put(url, { override: 'BLOCK', reason: 'Parcels lost' }).expect(200);
    expect(blocked.body.data).toMatchObject({
      override: 'BLOCK',
      overrideReason: 'Parcels lost',
      overrideBy: expect.any(String),
      prepaid: Serviceability.BLOCKED,
      cod: Serviceability.BLOCKED,
    });
    // Syncing keeps the override.
    await sync();
    expect((await rowOf('Lahore')).override).toBe('BLOCK');
    const [entry] = await auditEntries(db, 'courier_city_coverage.update');
    expect(entry).toBeDefined();

    const karachi = await cityId(app, 'Karachi');
    const allowed = await admin
      .put(`/admin/couriers/${mock}/coverage/${karachi}`, {
        override: 'ALLOW',
        reason: 'Agreed by phone',
      })
      .expect(200);
    expect(allowed.body.data).toMatchObject({ apiServiceable: false, cod: Serviceability.SERVED });

    const cleared = await admin.put(url, { override: null }).expect(200);
    expect(cleared.body.data).toMatchObject({
      override: null,
      overrideReason: null,
      overrideBy: null,
      cod: Serviceability.SERVED,
    });
    await admin.put(`/admin/couriers/${mock}/coverage/${karachi}`, { override: null }).expect(200);
  });

  it('filters by override and by whether the city is served', async () => {
    mockCourier(app).cities = [{ code: 'L1', name: 'Lahore', codAvailable: true }];
    await sync();
    const karachi = await cityId(app, 'Karachi');
    await admin
      .put(`/admin/couriers/${mock}/coverage/${karachi}`, { override: 'ALLOW', reason: 'Yes' })
      .expect(200);
    const served = await coverage('&served=true');
    expect(served.map((r) => r.city.nameEn).sort()).toEqual(['Karachi', 'Lahore']);
    expect((await coverage('&override=ALLOW')).map((r) => r.city.nameEn)).toEqual(['Karachi']);
    expect((await coverage('&served=false')).some((r) => r.city.nameEn === 'Lahore')).toBe(false);
    await admin.get(`/admin/couriers/${mock}/coverage?override=MAYBE`).expect(400);
    await admin.put(`/admin/couriers/${mock}/coverage/${karachi}`, { override: null }).expect(200);
  });

  it('queues a sync for a configured courier only', async () => {
    const queue = app.get<Queue>(getQueueToken(QueueName.COURIER_CITY_SYNC));
    await admin.post(`/admin/couriers/${mock}/coverage/sync`).expect(202);
    const jobs = await queue.getJobs(['waiting', 'delayed']);
    expect(jobs.some((job) => job.data?.courierId === mock)).toBe(true);

    const postex = await courierIdOf(db, CourierCode.POSTEX);
    const res = await admin.post(`/admin/couriers/${postex}/coverage/sync`).expect(409);
    expect(res.body.error.code).toBe(ErrorCode.COURIER_UNAVAILABLE);
    await expect(app.get(CourierCoverageService).sync(postex)).rejects.toMatchObject({
      code: ErrorCode.NOT_CONFIGURED,
    });
  });

  it('fails a sync when the courier does not answer, and keeps what it knew', async () => {
    mockCourier(app).cities = [{ code: 'L1', name: 'Lahore', codAvailable: true }];
    await sync();
    mockCourier(app).unreachable = true;
    await expect(sync()).rejects.toThrow(/unreachable/);
    expect((await rowOf('Lahore')).apiServiceable).toBe(true);
  });

  it('answers 404 for a courier or city that does not exist', async () => {
    const nobody = '00000000-0000-7000-8000-000000000000';
    await admin.get(`/admin/couriers/${nobody}/coverage`).expect(404);
    await admin.put(`/admin/couriers/${mock}/coverage/${nobody}`, { override: null }).expect(404);
  });
});
