import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { ShippingScreen } from './shipping-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.shipping');
  return { title: t('title') };
}

export default function ShippingPage() {
  return (
    <RequirePermission any={[Permission.SHIPPING_MANAGE]}>
      <ShippingScreen />
    </RequirePermission>
  );
}
