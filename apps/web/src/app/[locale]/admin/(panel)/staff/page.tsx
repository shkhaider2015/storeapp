import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { StaffScreen } from './staff-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.staff');
  return { title: t('title') };
}

export default function StaffPage() {
  return (
    <RequirePermission any={[Permission.STAFF_MANAGE]}>
      <StaffScreen />
    </RequirePermission>
  );
}
