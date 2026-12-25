import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { InventoryScreen } from './inventory-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.inventory');
  return { title: t('title') };
}

export default function InventoryPage() {
  return (
    <RequirePermission any={[Permission.INVENTORY_VIEW]}>
      <InventoryScreen />
    </RequirePermission>
  );
}
