import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { CouponsScreen } from './coupons-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.coupons');
  return { title: t('title') };
}

export default function CouponsPage() {
  return (
    <RequirePermission any={[Permission.COUPONS_MANAGE]}>
      <CouponsScreen />
    </RequirePermission>
  );
}
