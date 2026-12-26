'use client';

import {
  formatNumber,
  Limits,
  type Locale,
  Permission,
  StockLevel,
  VariantStatus,
} from '@storeapp/shared';
import { Button, Empty, Input, Select, Space, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { StockTag } from '@/components/admin/stock-tag';
import { usePermissions } from '@/components/admin/use-permissions';
import { localLabel, localName } from '@/features/catalog/localized';
import {
  type InventoryItem,
  type InventoryListQuery,
  useInventoryQuery,
} from '@/features/inventory/inventory-api';
import { AdjustStockModal } from './adjust-stock-modal';
import styles from './inventory.module.scss';
import { MovementsDrawer } from './movements-drawer';

/** Stock of every variant, by product, with manual adjustments and the history. */
export function InventoryScreen() {
  const t = useTranslations('admin.inventory');
  const tLevel = useTranslations('admin.stockLevel');
  const locale = useLocale() as Locale;
  const canAdjust = usePermissions().has(Permission.INVENTORY_ADJUST);
  const [query, setQuery] = useState<InventoryListQuery>({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
  });
  const { data, isFetching, error } = useInventoryQuery(query);
  const [adjusting, setAdjusting] = useState<InventoryItem | null>(null);
  const [history, setHistory] = useState<InventoryItem | null>(null);
  const filter = (patch: Partial<InventoryListQuery>) =>
    setQuery((current) => ({ ...current, ...patch, page: 1 }));

  const columns: TableProps<InventoryItem>['columns'] = [
    {
      key: 'product',
      title: t('columns.product'),
      render: (_, item) => (
        <div>
          <div>{localName(item.product, locale)}</div>
          <span className={styles.muted}>
            {item.values
              .map((value) => [localLabel(value, locale), value.unit].filter(Boolean).join(' '))
              .join(' / ')}
          </span>
        </div>
      ),
    },
    { key: 'sku', title: t('columns.sku'), render: (_, item) => <bdi dir="ltr">{item.sku}</bdi> },
    {
      key: 'stock',
      title: t('columns.stock'),
      align: 'end',
      render: (_, item) => formatNumber(item.stock, locale),
    },
    {
      key: 'committed',
      title: t('columns.committed'),
      align: 'end',
      render: (_, item) => formatNumber(item.committed, locale),
    },
    {
      key: 'onHand',
      title: t('columns.onHand'),
      align: 'end',
      render: (_, item) => formatNumber(item.onHand, locale),
    },
    {
      key: 'lowStock',
      title: t('columns.lowStock'),
      align: 'end',
      render: (_, item) => formatNumber(item.lowStockThreshold, locale),
    },
    {
      key: 'level',
      title: t('columns.level'),
      render: (_, item) => (
        <Space size={[4, 4]} wrap>
          <StockTag level={item.level} />
          {item.variantStatus === VariantStatus.DISABLED ? <Tag>{t('disabled')}</Tag> : null}
        </Space>
      ),
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, item) => (
        <Space size={4}>
          {canAdjust ? (
            <Button
              size="small"
              aria-label={t('actions.adjustLabel', { sku: item.sku })}
              onClick={() => setAdjusting(item)}
            >
              {t('actions.adjust')}
            </Button>
          ) : null}
          <Button
            size="small"
            aria-label={t('actions.historyLabel', { sku: item.sku })}
            onClick={() => setHistory(item)}
          >
            {t('actions.history')}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <div className={styles.filters}>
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
          placeholder={t('filters.level')}
          aria-label={t('filters.level')}
          value={query.level}
          onChange={(level) => filter({ level })}
          options={Object.values(StockLevel).map((level) => ({
            value: level,
            label: tLevel(level),
          }))}
        />
      </div>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<InventoryItem>
        rowKey="variantId"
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
      <AdjustStockModal variant={adjusting} onClose={() => setAdjusting(null)} />
      <MovementsDrawer variant={history} onClose={() => setHistory(null)} />
    </>
  );
}
