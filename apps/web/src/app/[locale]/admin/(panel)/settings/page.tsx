import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { SettingsScreen } from './settings-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.settings');
  return { title: t('title') };
}

export default function SettingsPage() {
  const P = Permission;
  return (
    <RequirePermission any={[P.SHIPPING_MANAGE, P.COD_RULES, P.SETTINGS_STORE]}>
      <SettingsScreen />
    </RequirePermission>
  );
}
