import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { RolesScreen } from './roles-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.roles');
  return { title: t('title') };
}

export default function RolesPage() {
  return (
    <RequirePermission any={[Permission.ROLES_MANAGE]}>
      <RolesScreen />
    </RequirePermission>
  );
}
