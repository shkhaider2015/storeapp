import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  AuditActorType,
  buildTheme,
  DEFAULT_THEME,
  ErrorCode,
  REDACTED,
  type Theme,
} from '@storeapp/shared';
import type Redis from 'ioredis';
import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AuditService } from '../src/core/audit/audit.service';
import { AuditPartitionService } from '../src/core/audit/audit-partitions.service';
import {
  type ContextActor,
  type RequestContextStore,
  runWithActor,
} from '../src/core/context/request-context';
import { DomainError } from '../src/core/http/domain-error';
import { REDIS } from '../src/core/redis/redis.module';
import ownerDataSource from '../src/database/data-source';
import { SETTINGS_CACHE_KEY, SettingsService } from '../src/modules/settings/settings.service';
import { createTestApp } from './support/create-test-app';

/** The seeded SUPER_ADMIN, acting as ADMIN: store_settings.updated_by references staff_users. */
const STAFF: ContextActor = { type: AuditActorType.STAFF, id: '', roles: ['ADMIN'] };
const OPERATIONAL = ['shipping.manage', 'cod.rules'];

describe('Audit log and store settings (e2e, real Postgres)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let cls: ClsService<RequestContextStore>;
  let settings: SettingsService;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    redis = app.get(REDIS);
    cls = app.get(ClsService);
    settings = app.get(SettingsService);
    await ownerDataSource.initialize();
    const [admin] = await db.query(`SELECT id FROM staff_users WHERE email = $1`, [
      process.env.SEED_SUPERADMIN_EMAIL,
    ]);
    STAFF.id = admin.id;
  });
  afterAll(async () => {
    await ownerDataSource.destroy();
    await app.close();
  });

  const asStaff = <T>(work: () => Promise<T>) => runWithActor(cls, STAFF, work);
  const currentVersion = async () => (await settings.get()).version;

  async function errorOf(p: Promise<unknown>): Promise<DomainError> {
    try {
      await p;
    } catch (e) {
      return e as DomainError;
    }
    throw new Error('expected an error');
  }

  describe('store settings', () => {
    it('GET /api/v1/store/settings returns the seeded public settings', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/store/settings').expect(200);
      expect(res.headers['cache-control']).toBe('public, max-age=60');
      expect(res.body.data).toMatchObject({
        brandName: { en: expect.any(String), ur: expect.any(String) },
        currencyCode: 'PKR',
        currencyMinorUnits: 2,
        theme: { primaryChoice: expect.any(String), light: expect.any(Object) },
        checkout: { codEnabled: expect.any(Boolean), returnWindowDays: expect.any(Number) },
        version: expect.any(Number),
      });
      // Staff-only values stay out of the public response.
      expect(res.body.data).not.toHaveProperty('orderNumberPrefix');
      expect(res.body.data).not.toHaveProperty('stageSlaMinutes');
      expect(res.body.data).not.toHaveProperty('updatedBy');
    });

    it('writes an audit entry with a diff when settings change (Phase 2 "done when")', async () => {
      const before = await settings.get();
      const newFee = before.codFee + 1_000;

      const result = await asStaff(() =>
        settings.updateOperational(
          { codFee: newFee, returnWindowDays: before.returnWindowDays },
          before.version,
          OPERATIONAL,
        ),
      );
      expect(result.settings.codFee).toBe(newFee);
      expect(result.settings.version).toBe(before.version + 1);
      expect(result.settings.updatedBy).toBe(STAFF.id);

      const [entry] = await db.query(
        `SELECT * FROM audit_logs WHERE action = 'store_settings.update' ORDER BY id DESC LIMIT 1`,
      );
      expect(entry).toMatchObject({
        actor_type: 'STAFF',
        actor_id: STAFF.id,
        actor_roles: ['ADMIN'],
        entity_type: 'store_settings',
        entity_id: '1',
      });
      // Only the changed field: returnWindowDays was sent unchanged; version,
      // updatedAt and updatedBy are never part of the diff.
      expect(entry.diff).toEqual({ codFee: { before: before.codFee, after: newFee } });
      expect(entry.before.codFee).toBe(before.codFee);
      expect(entry.after.codFee).toBe(newFee);
    });

    it('serves the new values after an update (cache refreshed on write)', async () => {
      const { version, lowStockDefault } = await settings.get();
      const next = lowStockDefault + 1; // always a change, however often the suite runs
      await asStaff(() =>
        settings.updateOperational({ lowStockDefault: next }, version, OPERATIONAL),
      );
      const cached = JSON.parse((await redis.get(SETTINGS_CACHE_KEY)) as string);
      expect(cached).toMatchObject({ lowStockDefault: next, version: version + 1 });
      expect((await settings.get()).lowStockDefault).toBe(next);
    });

    it('reloads from the database when the cache is empty', async () => {
      await redis.del(SETTINGS_CACHE_KEY);
      const fresh = await settings.get();
      expect(fresh.updatedAt).toBeInstanceOf(Date);
      expect(await redis.get(SETTINGS_CACHE_KEY)).not.toBeNull();
    });

    it('rejects a stale version with VERSION_CONFLICT and audits nothing', async () => {
      const version = await currentVersion();
      const [{ count: before }] = await db.query(`SELECT count(*)::int AS count FROM audit_logs`);
      const err = await errorOf(
        asStaff(() => settings.updateOperational({ codFee: 1 }, version - 1, OPERATIONAL)),
      );
      expect(err.code).toBe(ErrorCode.VERSION_CONFLICT);
      const [{ count: after }] = await db.query(`SELECT count(*)::int AS count FROM audit_logs`);
      expect(after).toBe(before);
      expect(await currentVersion()).toBe(version);
    });

    it('ignores fields outside the endpoint scope', async () => {
      const current = await settings.get();
      await asStaff(() =>
        settings.updateOperational(
          { orderNumberPrefix: 'HACK' } as unknown as { codFee: number },
          current.version,
          OPERATIONAL,
        ),
      );
      expect((await settings.get()).orderNumberPrefix).toBe(current.orderNumberPrefix);
    });

    it('validates the theme and reports contrast warnings without blocking the save', async () => {
      const version = await currentVersion();
      const invalid = { ...DEFAULT_THEME, light: { ...DEFAULT_THEME.light, text: 'red' } };
      const err = await errorOf(
        asStaff(() => settings.updateStore({ theme: invalid as Theme }, version)),
      );
      expect(err.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(err.details).toEqual([expect.objectContaining({ field: 'theme.light.text' })]);

      // White on coral fails AA (3.05:1): saved, with a warning.
      const lowContrast = buildTheme('skyBlue', 'coral');
      lowContrast.light.accentStrong = '#FF5A5F';
      const saved = await asStaff(() => settings.updateStore({ theme: lowContrast }, version));
      expect(saved.themeWarnings).toEqual([
        expect.objectContaining({
          mode: 'light',
          foreground: 'onAccent',
          background: 'accentStrong',
        }),
      ]);

      const restored = await asStaff(() =>
        settings.updateStore({ theme: DEFAULT_THEME }, saved.settings.version),
      );
      expect(restored.themeWarnings).toEqual([]);
    });
  });

  describe('audit log', () => {
    it('redacts sensitive fields in snapshots and diffs', async () => {
      const entityId = randomUUID();
      await asStaff(() =>
        app.get(AuditService).record({
          action: 'e2e.redaction',
          entityType: 'e2e',
          entityId,
          before: { name: 'a', passwordHash: 'old-hash' },
          after: { name: 'b', passwordHash: 'new-hash' },
          metadata: { apiKey: 'k-123', note: 'ok' },
        }),
      );
      const [entry] = await db.query('SELECT * FROM audit_logs WHERE entity_id = $1', [entityId]);
      expect(entry.diff).toEqual({
        name: { before: 'a', after: 'b' },
        passwordHash: REDACTED,
      });
      expect(entry.before.passwordHash).toBe(REDACTED);
      expect(entry.after.passwordHash).toBe(REDACTED);
      expect(entry.metadata).toEqual({ apiKey: REDACTED, note: 'ok' });
      expect(JSON.stringify(entry)).not.toMatch(/old-hash|new-hash|k-123/);
    });

    it('@Audit() records a successful action with the request context', async () => {
      const id = randomUUID();
      await request(app.getHttpServer())
        .post(`/api/v1/e2e/exports/${id}?token=secret-value`)
        .set('X-Request-Id', 'trace-audit-0001')
        .set('User-Agent', 'e2e-agent/1.0')
        .expect(200);

      const [entry] = await db.query('SELECT * FROM audit_logs WHERE entity_id = $1', [id]);
      expect(entry).toMatchObject({
        action: 'e2e.export',
        entity_type: 'e2e_report',
        actor_type: 'GUEST',
        request_id: 'trace-audit-0001',
        user_agent: 'e2e-agent/1.0',
        metadata: { method: 'POST', path: `/api/v1/e2e/exports/${id}?token=%5BREDACTED%5D` },
      });
      expect(entry.ip).toEqual(expect.any(String));
    });

    it('@Audit() records nothing when the handler fails', async () => {
      const id = randomUUID();
      await request(app.getHttpServer()).post(`/api/v1/e2e/exports-fail/${id}`).expect(500);
      expect(await db.query('SELECT 1 FROM audit_logs WHERE entity_id = $1', [id])).toHaveLength(0);
    });

    describe('is append-only at the database level (Phase 2 "done when")', () => {
      let entityId: string;

      beforeAll(async () => {
        entityId = randomUUID();
        await app.get(AuditService).record({ action: 'e2e.append_only', entityId });
      });

      it('the app role has no UPDATE or DELETE privilege', async () => {
        await expect(
          db.query(`UPDATE audit_logs SET action = 'x' WHERE entity_id = $1`, [entityId]),
        ).rejects.toThrow(/permission denied/);
        await expect(
          db.query('DELETE FROM audit_logs WHERE entity_id = $1', [entityId]),
        ).rejects.toThrow(/permission denied/);
        await expect(db.query('TRUNCATE audit_logs')).rejects.toThrow(/permission denied/);
      });

      it('the app role cannot bypass it through a partition', async () => {
        const [{ partition }] = await db.query(
          `SELECT tableoid::regclass::text AS partition FROM audit_logs WHERE entity_id = $1`,
          [entityId],
        );
        expect(partition).toMatch(/^audit_logs_y\d{4}m\d{2}$/);
        await expect(
          db.query(`UPDATE ${partition} SET action = 'x' WHERE entity_id = $1`, [entityId]),
        ).rejects.toThrow(/permission denied/);
        await expect(
          db.query(`DELETE FROM ${partition} WHERE entity_id = $1`, [entityId]),
        ).rejects.toThrow(/permission denied/);
      });

      it('even the schema owner is stopped by the trigger', async () => {
        await expect(
          ownerDataSource.query(`UPDATE audit_logs SET action = 'x' WHERE entity_id = $1`, [
            entityId,
          ]),
        ).rejects.toThrow(/append-only: UPDATE is not allowed/);
        await expect(
          ownerDataSource.query('DELETE FROM audit_logs WHERE entity_id = $1', [entityId]),
        ).rejects.toThrow(/append-only: DELETE is not allowed/);
        await expect(ownerDataSource.query('TRUNCATE audit_logs')).rejects.toThrow(
          /append-only: TRUNCATE is not allowed/,
        );
        const rows = await db.query('SELECT action FROM audit_logs WHERE entity_id = $1', [
          entityId,
        ]);
        expect(rows).toEqual([{ action: 'e2e.append_only' }]);
      });
    });

    it('the worker (app role) can create future partitions, which are append-only too', async () => {
      const result = await app.get(AuditPartitionService).ensurePartitions(6);
      expect(result.skipped).toEqual([]);
      const partitions: { name: string; can_update: boolean; can_delete: boolean }[] =
        await db.query(`
          SELECT c.relname AS name,
                 has_table_privilege(c.oid, 'UPDATE') AS can_update,
                 has_table_privilege(c.oid, 'DELETE') AS can_delete
          FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
          WHERE i.inhparent = 'audit_logs'::regclass`);
      expect(partitions.length).toBeGreaterThanOrEqual(8); // default + this month + 6 ahead
      expect(partitions.filter((p) => p.can_update || p.can_delete)).toEqual([]);
      // Running again changes nothing.
      expect(await app.get(AuditPartitionService).ensurePartitions(6)).toEqual({
        created: [],
        skipped: [],
      });
    });
  });
});
