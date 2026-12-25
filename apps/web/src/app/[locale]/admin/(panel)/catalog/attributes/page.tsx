import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { AttributesScreen } from './attributes-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.attributes');
  return { title: t('title') };
}

export default function AttributesPage() {
  return (
    <RequirePermission any={[Permission.CATALOG_VIEW]}>
      <AttributesScreen />
    </RequirePermission>
  );
}
