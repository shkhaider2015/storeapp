'use client';

import { type Permission } from '@storeapp/shared';
import { Result } from 'antd';
import { useTranslations } from 'next-intl';
import { type ReactNode } from 'react';
import { usePermissions } from './use-permissions';

export interface PermissionGateProps {
  /** Shown when the user holds at least one of these. */
  any?: readonly Permission[];
  /** Shown when the user holds every one of these. */
  all?: readonly Permission[];
  fallback?: ReactNode;
  children: ReactNode;
}

/** Shows children only with the right permissions. Convenience only; the API enforces. */
export function PermissionGate({ any, all, fallback = null, children }: PermissionGateProps) {
  const { hasAny, hasAll } = usePermissions();
  const allowed = (!any || hasAny(any)) && (!all || hasAll(all));
  return <>{allowed ? children : fallback}</>;
}

/** A whole admin page: a 403 result instead of the page without the permissions. */
export function RequirePermission(props: Omit<PermissionGateProps, 'fallback'>) {
  const t = useTranslations('admin.forbidden');
  return (
    <PermissionGate
      {...props}
      fallback={<Result status="403" title={t('title')} subTitle={t('description')} />}
    />
  );
}
