import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { CouriersScreen } from './couriers-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.couriers');
  return { title: t('title') };
}

export default function CouriersPage() {
  return (
    <RequirePermission any={[Permission.COURIERS_COVERAGE]}>
      <CouriersScreen />
    </RequirePermission>
  );
}
