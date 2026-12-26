'use client';

import { formatMoney, type Locale } from '@storeapp/shared';
import { Alert, Tabs } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { useAdminSettingsQuery } from '@/features/settings/settings-api';
import { Link } from '@/i18n/navigation';
import { CitiesTab } from './cities-tab';
import styles from './shipping.module.scss';
import { ZonesTab } from './zones-tab';

/** Shipping zones and cities. The default fee and threshold are store settings. */
export function ShippingScreen() {
  const t = useTranslations('admin.shipping');
  const locale = useLocale() as Locale;
  const { data: settings, error } = useAdminSettingsQuery();
  const { defaultShippingFee: fee, freeShippingThreshold: threshold } = settings ?? {};
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <ApiErrorAlert error={error} className={styles.alert} />
      {typeof fee === 'number' ? (
        <Alert
          type="info"
          className={styles.alert}
          title={
            threshold
              ? t('defaults.withThreshold', {
                  fee: formatMoney(fee, locale),
                  threshold: formatMoney(threshold, locale),
                })
              : t('defaults.feeOnly', { fee: formatMoney(fee, locale) })
          }
          description={<Link href="/admin/settings">{t('defaults.change')}</Link>}
        />
      ) : null}
      <Tabs
        items={[
          {
            key: 'zones',
            label: t('tabs.zones'),
            children: <ZonesTab storeThreshold={threshold ?? null} />,
          },
          { key: 'cities', label: t('tabs.cities'), children: <CitiesTab /> },
        ]}
      />
    </>
  );
}
