'use client';

import { PlusOutlined } from '@ant-design/icons';
import { Limits, type Locale, Province } from '@storeapp/shared';
import {
  App,
  Button,
  Empty,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  type TableProps,
  Tag,
} from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { useErrorText } from '@/components/common/use-error-text';
import { localName } from '@/features/catalog/localized';
import {
  type AdminCity,
  type CityListQuery,
  useAdminCitiesQuery,
  useDeleteCityMutation,
  useShippingZonesQuery,
} from '@/features/shipping/shipping-api';
import { CityDrawer } from './city-drawer';
import styles from './shipping.module.scss';

/** The API's `zoneId` filter for cities without a zone. */
const NO_ZONE = 'none';

/** The cities customers can choose, and the zone each one is in. */
export function CitiesTab() {
  const t = useTranslations('admin.shipping.cities');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const [query, setQuery] = useState<CityListQuery>({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
  });
  const { data, isFetching, error } = useAdminCitiesQuery(query);
  const { data: zones } = useShippingZonesQuery();
  const [deleteCity] = useDeleteCityMutation();
  const [drawer, setDrawer] = useState<{ city: AdminCity | null } | null>(null);
  const filter = (patch: Partial<CityListQuery>) =>
    setQuery((current) => ({ ...current, ...patch, page: 1 }));

  const remove = async ({ id, version }: AdminCity) => {
    try {
      await deleteCity({ id, version }).unwrap();
      void message.success(t('deleted'));
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const columns: TableProps<AdminCity>['columns'] = [
    {
      key: 'name',
      title: t('columns.name'),
      render: (_, c) => (
        <span className={styles.stack}>
          <span>{localName(c, locale)}</span>
          <bdi className={styles.muted}>{locale === 'ur' ? c.nameEn : c.nameUr}</bdi>
        </span>
      ),
    },
    {
      key: 'province',
      title: t('columns.province'),
      render: (_, c) => t(`province.${c.province}`),
    },
    {
      key: 'zone',
      title: t('columns.zone'),
      render: (_, c) =>
        c.shippingZone ? (
          <bdi>{c.shippingZone.name}</bdi>
        ) : (
          <span className={styles.muted}>{t('noZone')}</span>
        ),
    },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, c) => (
        <Tag color={c.isActive ? 'success' : undefined}>
          {c.isActive ? t('active') : t('inactive')}
        </Tag>
      ),
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, c) => {
        const name = localName(c, locale);
        return (
          <Space size={4}>
            <Button
              size="small"
              aria-label={t('editNamed', { name })}
              onClick={() => setDrawer({ city: c })}
            >
              {t('edit')}
            </Button>
            <Popconfirm
              title={t('confirmDelete', { name })}
              okText={t('delete')}
              cancelText={t('cancel')}
              okButtonProps={{ danger: true }}
              onConfirm={() => remove(c)}
            >
              <Button size="small" danger aria-label={t('deleteNamed', { name })}>
                {t('delete')}
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <div className={styles.toolbar}>
        <Input.Search
          allowClear
          className={styles.search}
          placeholder={t('filters.search')}
          aria-label={t('filters.search')}
          maxLength={Limits.SEARCH_MAX}
          onSearch={(value) => filter({ search: value.trim() || undefined })}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.province')}
          aria-label={t('filters.province')}
          value={query.province}
          onChange={(province) => filter({ province })}
          options={Object.values(Province).map((value) => ({
            value,
            label: t(`province.${value}`),
          }))}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.zone')}
          aria-label={t('filters.zone')}
          value={query.zoneId}
          onChange={(zoneId) => filter({ zoneId })}
          options={[
            { value: NO_ZONE, label: t('noZone') },
            ...(zones ?? []).map((z) => ({ value: z.id, label: z.name })),
          ]}
        />
        <Button
          type="primary"
          icon={<PlusOutlined />}
          className={styles.push}
          onClick={() => setDrawer({ city: null })}
        >
          {t('create')}
        </Button>
      </div>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<AdminCity>
        rowKey="id"
        columns={columns}
        dataSource={data?.items}
        loading={isFetching}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t('empty')} /> }}
        pagination={{
          current: query.page,
          pageSize: query.pageSize,
          total: data?.meta.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, Limits.PAGE_SIZE_DEFAULT, 50, Limits.PAGE_SIZE_MAX],
          onChange: (page, pageSize) => setQuery((current) => ({ ...current, page, pageSize })),
        }}
      />
      <CityDrawer
        open={drawer !== null}
        city={drawer?.city ?? null}
        zones={zones ?? []}
        onClose={() => setDrawer(null)}
      />
    </>
  );
}
