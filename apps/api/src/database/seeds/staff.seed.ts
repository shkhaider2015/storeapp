import {
  PERMISSION_DEFINITIONS,
  StaffUserStatus,
  SYSTEM_ROLE_DEFINITIONS,
  SystemRole,
} from '@storeapp/shared';
import type { DataSource } from 'typeorm';
import { hashPassword } from '../../core/auth/password';
import { uuidv7 } from '../../core/database/uuid';

/**
 * Writes the permission catalogue from packages/shared. Descriptions and groups follow
 * the code (permissions are never edited in the UI). Returns the codes that were new.
 */
export async function seedPermissions(dataSource: DataSource): Promise<string[]> {
  const inserted: string[] = [];
  for (const p of PERMISSION_DEFINITIONS) {
    const rows = (await dataSource.query(
      `INSERT INTO permissions (code, "group", description) VALUES ($1, $2, $3)
       ON CONFLICT (code) DO UPDATE SET "group" = EXCLUDED."group", description = EXCLUDED.description
         WHERE permissions."group" <> EXCLUDED."group" OR permissions.description <> EXCLUDED.description
       RETURNING code, (xmax = 0) AS inserted`,
      [p.code, p.group, p.description],
    )) as { code: string; inserted: boolean }[];
    if (rows[0]?.inserted) inserted.push(p.code);
  }
  return inserted;
}

/**
 * Creates missing system roles with their default permissions (doc 04). Existing roles
 * keep their edited permissions; they only receive defaults for permissions that are
 * new in this run, so a later phase's new permission reaches ADMIN once.
 * Returns true if anything was inserted.
 */
export async function seedSystemRoles(
  dataSource: DataSource,
  newPermissions: readonly string[],
): Promise<boolean> {
  let changed = false;
  const fresh = new Set(newPermissions);
  for (const def of SYSTEM_ROLE_DEFINITIONS) {
    const created = (await dataSource.query(
      `INSERT INTO roles (id, code, name, description, is_system, version)
       VALUES ($1, $2, $3, $4, true, 1)
       ON CONFLICT (code) DO NOTHING
       RETURNING id`,
      [uuidv7(), def.code, def.name, def.description],
    )) as { id: string }[];
    const [{ id }] = created.length
      ? (created as [{ id: string }])
      : ((await dataSource.query(`SELECT id FROM roles WHERE code = $1`, [def.code])) as [
          { id: string },
        ]);
    const grants = created.length ? def.permissions : def.permissions.filter((p) => fresh.has(p));
    for (const code of grants) {
      const rows = (await dataSource.query(
        `INSERT INTO role_permissions (role_id, permission_code) VALUES ($1, $2)
         ON CONFLICT DO NOTHING RETURNING role_id`,
        [id, code],
      )) as unknown[];
      changed ||= rows.length > 0;
    }
    changed ||= created.length > 0;
  }
  return changed;
}

export interface SuperAdminSeed {
  email?: string;
  fullName: string;
  password?: string;
}

/**
 * Creates the first SUPER_ADMIN from SEED_SUPERADMIN_* when no account holds the role.
 * The password is temporary: the account must change it before doing anything else.
 * Returns false when skipped (not configured, a super admin exists, or the email is taken).
 */
export async function seedSuperAdmin(
  dataSource: DataSource,
  seed: SuperAdminSeed,
): Promise<boolean> {
  const { email, password } = seed;
  if (!email || !password) return false;
  const [{ n }] = (await dataSource.query(
    `SELECT count(*)::int AS n FROM staff_user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.code = $1`,
    [SystemRole.SUPER_ADMIN],
  )) as [{ n: number }];
  if (n > 0) return false;

  const passwordHash = await hashPassword(password);
  return dataSource.transaction(async (manager) => {
    const users = (await manager.query(
      `INSERT INTO staff_users (id, full_name, email, password_hash, status, password_change_required, version)
       VALUES ($1, $2, lower($3), $4, $5, true, 1)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [uuidv7(), seed.fullName, email.trim(), passwordHash, StaffUserStatus.ACTIVE],
    )) as { id: string }[];
    const user = users[0];
    if (!user) return false;
    await manager.query(
      `INSERT INTO staff_user_roles (staff_user_id, role_id)
       SELECT $1, id FROM roles WHERE code = $2`,
      [user.id, SystemRole.SUPER_ADMIN],
    );
    return true;
  });
}
