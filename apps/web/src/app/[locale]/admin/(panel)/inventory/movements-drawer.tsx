'use client';

import { formatDateTime, formatNumber, type Locale } from '@storeapp/shared';
import { Button, Drawer, Empty, Table, type TableProps } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import {
  type InventoryMovement,
  useInventoryMovementsInfiniteQuery,
} from '@/features/inventory/inventory-api';
import styles from './inventory.module.scss';

interface Subject {
  variantId: string;
  sku: string;
}

/** Every change to a variant's stock, newest first. */
export function MovementsDrawer({
  variant,
  onClose,
}: {
  variant: Subject | null;
  onClose: () => void;
}) {
  const t = useTranslations('admin.inventory.history');
  return (
    <Drawer
      open={variant !== null}
      onClose={onClose}
      destroyOnHidden
      size={840}
      title={variant ? t('title', { sku: variant.sku }) : null}
    >
      {variant ? <Movements variantId={variant.variantId} /> : null}
    </Drawer>
  );
}

function Movements({ variantId }: { variantId: string }) {
  const t = useTranslations('admin.inventory.history');
  const tType = useTranslations('admin.inventory.types');
  const locale = useLocale() as Locale;
  const { data, error, isFetching, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInventoryMovementsInfiniteQuery(variantId);
  const items = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);

  const columns: TableProps<InventoryMovement>['columns'] = [
    {
      key: 'time',
      title: t('time'),
      render: (_, row) => formatDateTime(row.createdAt, locale, 'dateTime'),
    },
    { key: 'type', title: t('type'), render: (_, row) => tType(row.type) },
    {
      key: 'change',
      title: t('change'),
      align: 'end',
      render: (_, row) => (
        <bdi dir="ltr">
          {row.quantityDelta > 0 ? '+' : ''}
          {formatNumber(row.quantityDelta, locale)}
        </bdi>
      ),
    },
    {
      key: 'after',
      title: t('after'),
      align: 'end',
      render: (_, row) => formatNumber(row.stockAfter, locale),
    },
    { key: 'reason', title: t('reason'), render: (_, row) => row.reason },
    { key: 'by', title: t('by'), render: (_, row) => row.actorName ?? t('system') },
  ];

  return (
    <>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<InventoryMovement>
        size="small"
        rowKey="id"
        columns={columns}
        dataSource={items}
        loading={isFetching && !isFetchingNextPage}
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t('empty')} /> }}
      />
      {hasNextPage ? (
        <div className={styles.more}>
          <Button loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {t('loadMore')}
          </Button>
        </div>
      ) : null}
    </>
  );
}
