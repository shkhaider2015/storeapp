'use client';

import { Spin, Tabs, type TabsProps } from 'antd';
import { useTranslations } from 'next-intl';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { useAdminSettingsQuery } from '@/features/settings/settings-api';
import { OperationalForm } from './operational-form';
import styles from './settings.module.scss';
import { StoreForm } from './store-form';
import { ThemeForm } from './theme-form';

/**
 * Operational settings (shipping/COD staff, per field) and store settings and theme
 * (SUPER_ADMIN). The API returns only the fields the user may edit.
 */
export function SettingsScreen() {
  const t = useTranslations('admin.settings');
  const { data: settings, isLoading, error } = useAdminSettingsQuery();

  const items: TabsProps['items'] = [];
  if (settings?.operationalFields.length) {
    items.push({
      key: 'operational',
      label: t('tabs.operational'),
      children: <OperationalForm settings={settings} />,
    });
  }
  if (settings?.canEditStore) {
    items.push(
      { key: 'store', label: t('tabs.store'), children: <StoreForm settings={settings} /> },
      { key: 'theme', label: t('tabs.theme'), children: <ThemeForm settings={settings} /> },
    );
  }

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <ApiErrorAlert error={error} className={styles.alert} />
      {isLoading ? <Spin /> : settings ? <Tabs items={items} /> : null}
    </>
  );
}
