import { ALL_PERMISSIONS, Permission, SUPER_ADMIN_ONLY_PERMISSIONS } from './permissions';

/** Roles seeded in every deployment (docs/04-permissions.md). */
export const SystemRole = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  PICKER: 'PICKER',
  VERIFIER: 'VERIFIER',
  PACKER: 'PACKER',
} as const;

export type SystemRole = (typeof SystemRole)[keyof typeof SystemRole];

export const SYSTEM_ROLES: readonly SystemRole[] = Object.values(SystemRole);

export function isSystemRole(code: string): code is SystemRole {
  return (SYSTEM_ROLES as readonly string[]).includes(code);
}

export interface SystemRoleDefinition {
  code: SystemRole;
  name: string;
  description: string;
  /** Granted when the role is first seeded. SUPER_ADMIN holds every permission implicitly. */
  permissions: readonly Permission[];
}

const P = Permission;

/** Default matrix of doc 04. ADMIN gets every permission that is not SUPER_ADMIN-only. */
export const SYSTEM_ROLE_DEFINITIONS: readonly SystemRoleDefinition[] = [
  {
    code: SystemRole.SUPER_ADMIN,
    name: 'Super admin',
    description: 'Every permission, including staff, roles, store settings and audit logs',
    permissions: [],
  },
  {
    code: SystemRole.ADMIN,
    name: 'Admin',
    description: 'Runs the store day to day',
    permissions: ALL_PERMISSIONS.filter((p) => !SUPER_ADMIN_ONLY_PERMISSIONS.has(p)),
  },
  {
    code: SystemRole.PICKER,
    name: 'Picker',
    description: 'Picks order items in the warehouse',
    permissions: [P.FULFILLMENT_PICK, P.INVENTORY_VIEW],
  },
  {
    code: SystemRole.VERIFIER,
    name: 'Verifier',
    description: 'Checks picked items against the order',
    permissions: [P.FULFILLMENT_VERIFY],
  },
  {
    code: SystemRole.PACKER,
    name: 'Packer',
    description: 'Packs, books and hands parcels to the courier',
    permissions: [P.FULFILLMENT_PACK, P.FULFILLMENT_HANDOVER, P.SHIPMENTS_VIEW],
  },
];

/**
 * Effective permissions of a staff user: the union of their roles' permissions, or every
 * permission (including ones added later) when they hold SUPER_ADMIN.
 */
export function effectivePermissions(
  roleCodes: readonly string[],
  rolePermissions: Iterable<string>,
): Permission[] {
  if (roleCodes.includes(SystemRole.SUPER_ADMIN)) return [...ALL_PERMISSIONS];
  const held = new Set(rolePermissions);
  return ALL_PERMISSIONS.filter((p) => held.has(p));
}
