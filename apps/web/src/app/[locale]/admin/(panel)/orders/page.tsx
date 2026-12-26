import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { OrdersScreen } from './orders-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.orders');
  return { title: t('title') };
}

export default function OrdersPage() {
  return (
    <RequirePermission any={[Permission.ORDERS_VIEW]}>
      <OrdersScreen />
    </RequirePermission>
  );
}
