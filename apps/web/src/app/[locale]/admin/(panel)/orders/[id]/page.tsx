import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { OrderDetailScreen } from './order-detail-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.orders');
  return { title: t('detail.title') };
}

export default async function OrderPage({ params }: PageProps<'/[locale]/admin/orders/[id]'>) {
  const { id } = await params;
  return (
    <RequirePermission any={[Permission.ORDERS_VIEW]}>
      <OrderDetailScreen id={id} />
    </RequirePermission>
  );
}
