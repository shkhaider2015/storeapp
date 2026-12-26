'use client';

import { SyncOutlined } from '@ant-design/icons';
import { CoverageOverride, formatDateTime, Limits, type Locale } from '@storeapp/shared';
import { App, Button, Empty, Input, Select, Space, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { ServiceabilityTag } from '@/components/admin/serviceability-tag';
import { useErrorText } from '@/components/common/use-error-text';
import { localText } from '@/features/catalog/localized';
import {
  type CoverageQuery,
  type CoverageRow,
  useCouriersQuery,
  useCoverageQuery,
  useSyncCoverageMutation,
} from '@/features/couriers/couriers-api';
import styles from './couriers.module.scss';
import { OverrideModal } from './override-modal';

/** Which cities each courier serves: its own list, synced every night, and staff overrides. */
export function CouriersScreen() {
  const t = useTranslations('admin.couriers');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const couriers = useCouriersQuery();
  const [chosen, setChosen] = useState<string>();
  const courierId = chosen ?? couriers.data?.find((c) => c.available)?.id ?? couriers.data?.[0]?.id;
  const courier = couriers.data?.find((c) => c.id === courierId);
  const [query, setQuery] = useState<CoverageQuery>({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
  });
  const coverage = useCoverageQuery({ courierId: courierId ?? '', ...query }, { skip: !courierId });
  const [sync, syncing] = useSyncCoverageMutation();
  const [editing, setEditing] = useState<CoverageRow | null>(null);
  const filter = (patch: Partial<CoverageQuery>) =>
    setQuery((now) => ({ ...now, ...patch, page: 1 }));

  const columns: TableProps<CoverageRow>['columns'] = [
    {
      key: 'city',
      title: t('columns.city'),
      render: (_, row) => (
        <span className={styles.stack}>
          <bdi>{localText(row.city.nameEn, row.city.nameUr, locale)}</bdi>
          {row.courierCityName ? (
            <span className={styles.muted}>
              {t('asCalled')} <bdi>{row.courierCityName}</bdi>
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'prepaid',
      title: t('columns.prepaid'),
      render: (_, row) => <ServiceabilityTag value={row.prepaid} />,
    },
    {
      key: 'cod',
      title: t('columns.cod'),
      render: (_, row) => <ServiceabilityTag value={row.cod} />,
    },
    {
      key: 'list',
      title: t('columns.list'),
      render: (_, row) =>
        row.lastSyncedAt ? (
          <span className={styles.stack}>
            <span>{row.apiServiceable ? t('listed') : t('notListed')}</span>
            <span className={styles.muted}>
              {formatDateTime(row.lastSyncedAt, locale, 'dateTime')}
            </span>
          </span>
        ) : (
          <span className={styles.muted}>{t('neverSynced')}</span>
        ),
    },
    {
      key: 'override',
      title: t('columns.override'),
      render: (_, row) =>
        row.override ? (
          <span className={styles.stack}>
            <Tag color={row.override === CoverageOverride.ALLOW ? 'success' : 'error'}>
              {t(`override.${row.override}`)}
            </Tag>
            {row.overrideReason ? <bdi>{row.overrideReason}</bdi> : null}
            <span className={styles.muted}>
              {t('by', {
                name: row.overrideBy ?? '—',
                time: row.overrideAt ? formatDateTime(row.overrideAt, locale, 'dateTime') : '—',
              })}
            </span>
          </span>
        ) : (
          <span className={styles.muted}>—</span>
        ),
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, row) => (
        <Button
          size="small"
          aria-label={t('changeNamed', {
            city: localText(row.city.nameEn, row.city.nameUr, locale),
          })}
          onClick={() => setEditing(row)}
        >
          {t('change')}
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button
            icon={<SyncOutlined />}
            disabled={!courier?.configured}
            loading={syncing.isLoading}
            onClick={() =>
              courierId &&
              void sync(courierId)
                .unwrap()
                .then(() => message.success(t('syncQueued')))
                .catch((err: unknown) => message.error(errorText(err)))
            }
          >
            {t('sync')}
          </Button>
        }
      />
      <ApiErrorAlert error={couriers.error ?? coverage.error} className={styles.alert} />
      <div className={styles.filters}>
        <Select
          className={styles.select}
          aria-label={t('courier')}
          value={courierId}
          onChange={(id) => {
            setChosen(id);
            setQuery((now) => ({ ...now, page: 1 }));
          }}
          options={(couriers.data ?? []).map((c) => ({
            value: c.id,
            label: c.available
              ? c.name
              : `${c.name} (${t(c.configured ? 'off' : 'notConfigured')})`,
          }))}
        />
        <Input.Search
          allowClear
          className={styles.search}
          placeholder={t('filters.search')}
          aria-label={t('filters.search')}
          onSearch={(text) => filter({ search: text.trim() || undefined })}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.served')}
          aria-label={t('filters.served')}
          value={query.served}
          onChange={(served) => filter({ served })}
          options={[
            { value: true, label: t('filters.servedYes') },
            { value: false, label: t('filters.servedNo') },
          ]}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.override')}
          aria-label={t('filters.override')}
          value={query.override}
          onChange={(override) => filter({ override })}
          options={[...Object.values(CoverageOverride), 'NONE' as const].map((value) => ({
            value,
            label: t(`override.${value}`),
          }))}
        />
      </div>
      {courier && !courier.available ? (
        <Space className={styles.alert}>
          <Tag>{t(courier.configured ? 'off' : 'notConfigured')}</Tag>
          <span className={styles.muted}>{t('unavailableHint')}</span>
        </Space>
      ) : null}
      <Table<CoverageRow>
        rowKey={(row) => row.city.id}
        columns={columns}
        dataSource={coverage.data?.items}
        loading={coverage.isFetching}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t('empty')} /> }}
        pagination={{
          current: query.page,
          pageSize: query.pageSize,
          total: coverage.data?.meta.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, Limits.PAGE_SIZE_DEFAULT, 50, Limits.PAGE_SIZE_MAX],
          onChange: (page, pageSize) => setQuery((now) => ({ ...now, page, pageSize })),
        }}
      />
      {editing && courierId ? (
        <OverrideModal courierId={courierId} row={editing} onClose={() => setEditing(null)} />
      ) : null}
    </>
  );
}
