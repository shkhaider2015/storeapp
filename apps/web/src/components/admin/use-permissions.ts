'use client';

import { hasAllPermissions, hasAnyPermission, type Permission } from '@storeapp/shared';
import { useMemo } from 'react';
import { useMeQuery } from '@/features/auth/auth-api';

export interface PermissionCheck {
  has(permission: Permission): boolean;
  hasAny(permissions: readonly Permission[]): boolean;
  hasAll(permissions: readonly Permission[]): boolean;
}

/**
 * The signed-in staff user's effective permissions (from `/auth/staff/me`). For showing
 * menus and buttons only: the API checks every request (CLAUDE.md rule 11).
 */
export function usePermissions(): PermissionCheck {
  const { data } = useMeQuery();
  return useMemo(() => {
    const held = new Set<string>(data?.permissions ?? []);
    return {
      has: (permission) => held.has(permission),
      hasAny: (permissions) => hasAnyPermission(held, permissions),
      hasAll: (permissions) => hasAllPermissions(held, permissions),
    };
  }, [data]);
}
