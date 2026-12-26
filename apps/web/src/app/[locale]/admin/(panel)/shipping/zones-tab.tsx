'use client';

import { PlusOutlined } from '@ant-design/icons';
import { formatMoney, type Locale } from '@storeapp/shared';
import { App, Button, Empty, Popconfirm, Space, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { useErrorText } from '@/components/common/use-error-text';
import { localName } from '@/features/catalog/localized';
import {
  type ShippingZone,
  useDeleteShippingZoneMutation,
  useShippingZonesQuery,
} from '@/features/shipping/shipping-api';
import styles from './shipping.module.scss';
import { ZoneDrawer } from './zone-drawer';

/** Cities named in the table before "and n more". */
const NAMED = 6;

export function ZonesTab({ storeThreshold }: { storeThreshold: number | null }) {
  const t = useTranslations('admin.shipping.zones');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const { data: zones, isFetching, error } = useShippingZonesQuery();
  const [deleteZone] = useDeleteShippingZoneMutation();
  const [drawer, setDrawer] = useState<{ zone: ShippingZone | null } | null>(null);

  const remove = async ({ id, version }: ShippingZone) => {
    try {
      await deleteZone({ id, version }).unwrap();
      void message.success(t('deleted'));
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const threshold = (zone: ShippingZone) => {
    if (zone.freeShippingThreshold !== null) {
      return <bdi>{formatMoney(zone.freeShippingThreshold, locale)}</bdi>;
    }
    return (
      <span className={styles.muted}>
        {storeThreshold
          ? t('storeThreshold', { amount: formatMoney(storeThreshold, locale) })
          : t('noThreshold')}
      </span>
    );
  };

  const cityNames = ({ cities }: ShippingZone) => {
    if (!cities.length) return <span className={styles.muted}>{t('noCities')}</span>;
    const names = cities.slice(0, NAMED).map((city) => localName(city, locale));
    const rest = cities.length - names.length;
    return (
      <div className={styles.cities}>
        {names.join(t('separator'))}
        {rest ? ` ${t('more', { count: rest })}` : null}
      </div>
    );
  };

  const columns: TableProps<ShippingZone>['columns'] = [
    { key: 'name', title: t('columns.name'), render: (_, z) => <bdi>{z.name}</bdi> },
    {
      key: 'fee',
      title: t('columns.fee'),
      render: (_, z) => <bdi>{formatMoney(z.fee, locale)}</bdi>,
    },
    { key: 'threshold', title: t('columns.threshold'), render: (_, z) => threshold(z) },
    { key: 'cities', title: t('columns.cities'), render: (_, z) => cityNames(z) },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, z) => (
        <Tag color={z.isActive ? 'success' : undefined}>
          {z.isActive ? t('active') : t('inactive')}
        </Tag>
      ),
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, z) => (
        <Space size={4}>
          <Button
            size="small"
            aria-label={t('editNamed', { name: z.name })}
            onClick={() => setDrawer({ zone: z })}
          >
            {t('edit')}
          </Button>
          <Popconfirm
            title={t('confirmDelete', { name: z.name })}
            description={t('deleteHint')}
            okText={t('delete')}
            cancelText={t('cancel')}
            okButtonProps={{ danger: true }}
            onConfirm={() => remove(z)}
          >
            <Button size="small" danger aria-label={t('deleteNamed', { name: z.name })}>
              {t('delete')}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <div className={styles.toolbar}>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          className={styles.push}
          onClick={() => setDrawer({ zone: null })}
        >
          {t('create')}
        </Button>
      </div>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<ShippingZone>
        rowKey="id"
        columns={columns}
        dataSource={zones}
        loading={isFetching}
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t('empty')} /> }}
      />
      <ZoneDrawer
        open={drawer !== null}
        zone={drawer?.zone ?? null}
        zones={zones ?? []}
        onClose={() => setDrawer(null)}
      />
    </>
  );
}
