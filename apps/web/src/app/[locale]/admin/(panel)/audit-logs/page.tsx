import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { AuditScreen } from './audit-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.audit');
  return { title: t('title') };
}

export default function AuditLogsPage() {
  return (
    <RequirePermission any={[Permission.AUDIT_VIEW]}>
      <AuditScreen />
    </RequirePermission>
  );
}
