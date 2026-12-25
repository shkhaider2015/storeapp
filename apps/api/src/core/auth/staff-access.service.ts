import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as Sentry from '@sentry/nestjs';
import { effectivePermissions, type Permission, type StaffUserStatus } from '@storeapp/shared';
import type Redis from 'ioredis';
import { DataSource, type EntityManager } from 'typeorm';
import { REDIS } from '../redis/redis.module';

/** What the guard needs to authorize a staff request. */
export interface StaffAccess {
  userId: string;
  status: StaffUserStatus;
  permsVersion: number;
  passwordChangeRequired: boolean;
  roles: string[];
  permissions: Permission[];
}

const cacheKey = (userId: string) => `staff:access:${userId}`;
/** Bounds how long a missed cache refresh (Redis down at the wrong moment) can last. */
const CACHE_TTL_SECONDS = 300;

/** Caches the snapshot unless the cache already holds the same or a newer perms_version. */
const CACHE_IF_NEWER = `
local current = redis.call('GET', KEYS[1])
if current then
  local ok, cached = pcall(cjson.decode, current)
  if ok and tonumber(cached.permsVersion) and tonumber(cached.permsVersion) >= tonumber(ARGV[2]) then
    return 0
  end
end
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[3])
return 1`;

interface AccessRow {
  status: StaffUserStatus;
  perms_version: number;
  password_change_required: boolean;
  roles: string[];
  permissions: string[];
}

/**
 * Effective access of staff users, read on every authenticated request. PostgreSQL is the
 * source of truth; Redis caches a snapshot keyed by user and versioned by
 * `perms_version`. Every change to a user's status, roles, role permissions or password
 * bumps `perms_version` (`bumpPermsVersion`) and then publishes the new snapshot
 * (`refresh`), so access tokens carrying the old version are refused immediately
 * (CLAUDE.md rule 14).
 */
@Injectable()
export class StaffAccessService {
  private readonly logger = new Logger(StaffAccessService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /**
   * @param minVersion a token's perms_version: a cached snapshot older than it missed a
   * refresh, so the database is read instead.
   */
  async get(userId: string, minVersion = 0): Promise<StaffAccess | null> {
    const cached = await this.redis.get(cacheKey(userId));
    if (cached) {
      const access = JSON.parse(cached) as StaffAccess;
      if (access.permsVersion >= minVersion) return access;
    }
    const access = await this.load(userId);
    if (access) await this.cache(access);
    return access;
  }

  /**
   * Increments perms_version for the users, in the caller's transaction. A counter, not
   * a business field, so it is written directly (not audited); the change that caused it
   * is audited. Call `refresh` with the same ids after the commit.
   */
  async bumpPermsVersion(manager: EntityManager, userIds: readonly string[]): Promise<void> {
    if (!userIds.length) return;
    await manager.query(
      `UPDATE staff_users SET perms_version = perms_version + 1 WHERE id = ANY($1::uuid[])`,
      [userIds],
    );
  }

  /** Publishes fresh snapshots after a committed change. Failures are reported, not thrown. */
  async refresh(userIds: readonly string[]): Promise<void> {
    for (const userId of new Set(userIds)) {
      try {
        const access = await this.load(userId);
        if (access) await this.cache(access);
        else await this.redis.del(cacheKey(userId));
      } catch (err) {
        // The TTL bounds the damage; sessions were already revoked where it matters.
        this.logger.error({ err, userId }, 'Staff access cache refresh failed');
        Sentry.captureException(err);
      }
    }
  }

  private async load(userId: string): Promise<StaffAccess | null> {
    const rows = (await this.dataSource.query(
      `SELECT u.status, u.perms_version, u.password_change_required,
              COALESCE(array_agg(DISTINCT r.code) FILTER (WHERE r.code IS NOT NULL), '{}') AS roles,
              COALESCE(array_agg(DISTINCT rp.permission_code) FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS permissions
         FROM staff_users u
         LEFT JOIN staff_user_roles ur ON ur.staff_user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
        WHERE u.id = $1
        GROUP BY u.id`,
      [userId],
    )) as AccessRow[];
    const row = rows[0];
    if (!row) return null;
    const roles = [...row.roles].sort();
    return {
      userId,
      status: row.status,
      permsVersion: row.perms_version,
      passwordChangeRequired: row.password_change_required,
      roles,
      permissions: effectivePermissions(roles, row.permissions),
    };
  }

  private async cache(access: StaffAccess): Promise<void> {
    await this.redis.eval(
      CACHE_IF_NEWER,
      1,
      cacheKey(access.userId),
      JSON.stringify(access),
      access.permsVersion,
      CACHE_TTL_SECONDS,
    );
  }
}
