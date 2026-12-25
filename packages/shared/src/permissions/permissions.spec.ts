import {
  ALL_PERMISSIONS,
  hasAllPermissions,
  hasAnyPermission,
  isGrantablePermission,
  isPermission,
  Permission,
  PERMISSION_DEFINITIONS,
  SUPER_ADMIN_ONLY_PERMISSIONS,
} from './permissions';
import { effectivePermissions, SYSTEM_ROLE_DEFINITIONS, SYSTEM_ROLES, SystemRole } from './roles';

describe('permission catalogue', () => {
  it('defines every code exactly once', () => {
    expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length);
    expect([...ALL_PERMISSIONS].sort()).toEqual(Object.values(Permission).sort());
  });

  it('uses `<area>.<action>` codes', () => {
    for (const code of ALL_PERMISSIONS) expect(code).toMatch(/^[a-z]+\.[a-z_]+$/);
  });

  it('marks the doc 04 SUPER_ADMIN-only group', () => {
    expect([...SUPER_ADMIN_ONLY_PERMISSIONS].sort()).toEqual(
      [
        'audit.export',
        'audit.view',
        'couriers.config',
        'integrations.view',
        'roles.manage',
        'settings.store',
        'staff.manage',
        'system.view',
        'templates.manage',
      ].sort(),
    );
    for (const def of PERMISSION_DEFINITIONS) {
      expect(def.superAdminOnly).toBe(def.group === 'super_admin');
    }
  });

  it('never treats SUPER_ADMIN-only or unknown codes as grantable', () => {
    expect(isGrantablePermission('orders.view')).toBe(true);
    expect(isGrantablePermission('staff.manage')).toBe(false);
    expect(isGrantablePermission('orders.delete_everything')).toBe(false);
    expect(isPermission('staff.manage')).toBe(true);
  });

  it('checks all-of and any-of requirements', () => {
    const held = ['orders.view', 'orders.confirm'];
    expect(hasAllPermissions(held, [Permission.ORDERS_VIEW, Permission.ORDERS_CONFIRM])).toBe(true);
    expect(hasAllPermissions(held, [Permission.ORDERS_VIEW, Permission.ORDERS_CANCEL])).toBe(false);
    expect(hasAnyPermission(held, [Permission.ORDERS_CANCEL, Permission.ORDERS_VIEW])).toBe(true);
    expect(hasAnyPermission(held, [Permission.COD_RULES])).toBe(false);
  });
});

describe('system roles', () => {
  const byCode = Object.fromEntries(SYSTEM_ROLE_DEFINITIONS.map((r) => [r.code, r]));

  it('defines each system role once', () => {
    expect(SYSTEM_ROLE_DEFINITIONS.map((r) => r.code).sort()).toEqual([...SYSTEM_ROLES].sort());
  });

  it('never grants a SUPER_ADMIN-only permission to another role by default', () => {
    for (const role of SYSTEM_ROLE_DEFINITIONS) {
      for (const p of role.permissions) expect(SUPER_ADMIN_ONLY_PERMISSIONS.has(p)).toBe(false);
    }
  });

  it('matches the doc 04 default matrix for warehouse roles', () => {
    expect([...byCode.PICKER!.permissions].sort()).toEqual(['fulfillment.pick', 'inventory.view']);
    expect(byCode.VERIFIER!.permissions).toEqual(['fulfillment.verify']);
    expect([...byCode.PACKER!.permissions].sort()).toEqual([
      'fulfillment.handover',
      'fulfillment.pack',
      'shipments.view',
    ]);
  });

  it('gives ADMIN every operational permission, including shipping and COD rules', () => {
    const admin = new Set(byCode.ADMIN!.permissions);
    expect(admin.has(Permission.SHIPPING_MANAGE)).toBe(true);
    expect(admin.has(Permission.COD_RULES)).toBe(true);
    expect(admin.size).toBe(ALL_PERMISSIONS.length - SUPER_ADMIN_ONLY_PERMISSIONS.size);
  });

  it('gives SUPER_ADMIN every permission, and others the union of their roles', () => {
    expect(effectivePermissions([SystemRole.SUPER_ADMIN], [])).toEqual([...ALL_PERMISSIONS]);
    expect(
      effectivePermissions(['PICKER', 'VERIFIER'], ['fulfillment.verify', 'fulfillment.pick']),
    ).toEqual(['fulfillment.pick', 'fulfillment.verify']);
    // Unknown codes left in the database are ignored.
    expect(effectivePermissions(['CUSTOM'], ['legacy.code'])).toEqual([]);
  });
});
