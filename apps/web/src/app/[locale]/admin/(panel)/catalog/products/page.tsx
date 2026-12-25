import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { ProductsScreen } from './products-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.products');
  return { title: t('title') };
}

export default function ProductsPage() {
  return (
    <RequirePermission any={[Permission.CATALOG_VIEW]}>
      <ProductsScreen />
    </RequirePermission>
  );
}
