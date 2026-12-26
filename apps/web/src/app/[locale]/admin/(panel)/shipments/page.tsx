import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { ShipmentsScreen } from './shipments-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.shipments');
  return { title: t('title') };
}

export default function ShipmentsPage() {
  return (
    <RequirePermission any={[Permission.SHIPMENTS_VIEW]}>
      <ShipmentsScreen />
    </RequirePermission>
  );
}
