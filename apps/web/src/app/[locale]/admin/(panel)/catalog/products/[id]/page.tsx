import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { ProductEditor } from './product-editor';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.products');
  return { title: t('title') };
}

export default async function ProductPage({
  params,
}: PageProps<'/[locale]/admin/catalog/products/[id]'>) {
  const { id } = await params;
  return (
    <RequirePermission any={[Permission.CATALOG_VIEW]}>
      <ProductEditor id={id} />
    </RequirePermission>
  );
}
