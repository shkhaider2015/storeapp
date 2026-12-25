import { ErrorCode, StaffUserStatus, SystemRole } from '@storeapp/shared';
import type { EntityManager } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';

/**
 * Serializes changes that could remove the last active SUPER_ADMIN, so two
 * SUPER_ADMINs deactivating each other at the same moment cannot both succeed.
 * Call inside the transaction, before reading.
 */
export async function lockSuperAdminChanges(manager: EntityManager): Promise<void> {
  await manager.query(`SELECT pg_advisory_xact_lock(hashtext('staff:super_admins'))`);
}

/** Fails with LAST_SUPER_ADMIN unless another active SUPER_ADMIN than `staffUserId` remains. */
export async function assertAnotherSuperAdmin(
  manager: EntityManager,
  staffUserId: string,
): Promise<void> {
  const rows = (await manager.query(
    `SELECT count(*)::int AS n
       FROM staff_users u
       JOIN staff_user_roles ur ON ur.staff_user_id = u.id
       JOIN roles r ON r.id = ur.role_id
      WHERE r.code = $1 AND u.status = $2 AND u.id <> $3`,
    [SystemRole.SUPER_ADMIN, StaffUserStatus.ACTIVE, staffUserId],
  )) as { n: number }[];
  if ((rows[0]?.n ?? 0) === 0) {
    throw DomainError.conflict(
      ErrorCode.LAST_SUPER_ADMIN,
      'The store needs at least one active super admin',
    );
  }
}
