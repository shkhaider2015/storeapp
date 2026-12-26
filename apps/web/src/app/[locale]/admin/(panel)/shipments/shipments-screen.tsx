'use client';

import {
  formatDateTime,
  formatMoney,
  formatNumber,
  Limits,
  type Locale,
  Permission,
} from '@storeapp/shared';
import { Badge, Empty, Space, Table, type TableProps, Tabs } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { LabelButton } from '@/components/admin/paper-buttons';
import { ShipmentStatusTag } from '@/components/admin/shipment-status-tag';
import { usePermissions } from '@/components/admin/use-permissions';
import { localText } from '@/features/catalog/localized';
import { useOrderQueueCountsQuery } from '@/features/orders/admin-orders-api';
import { type ShipmentSummary, useShipmentsQuery } from '@/features/shipments/shipments-api';
import { Link } from '@/i18n/navigation';
import styles from '../orders/orders.module.scss';
import { ShipmentActions } from './shipment-actions';

/** Bookings with couriers; those that failed come first, for they wait for a decision. */
export function ShipmentsScreen() {
  const t = useTranslations('admin.shipments');
  const locale = useLocale() as Locale;
  const { has } = usePermissions();
  const manages = has(Permission.SHIPMENTS_MANAGE);
  const [tab, setTab] = useState<'failed' | 'all'>(manages ? 'failed' : 'all');
  const [page, setPage] = useState<{ page: number; pageSize: number }>({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
  });
  const counts = useOrderQueueCountsQuery(undefined, { skip: !has(Permission.ORDERS_VIEW) });
  const waiting = counts.data?.bookingFailed ?? 0;
  const list = useShipmentsQuery({ ...page, ...(tab === 'failed' && { bookingFailed: true }) });

  const columns: TableProps<ShipmentSummary>['columns'] = [
    {
      key: 'order',
      title: t('columns.order'),
      render: (_, shipment) => {
        const number = <bdi dir="ltr">{shipment.orderNumber}</bdi>;
        return (
          <span className={styles.stack}>
            {has(Permission.ORDERS_VIEW) ? (
              <Link href={`/admin/orders/${shipment.orderId}`}>{number}</Link>
            ) : (
              number
            )}
            <span className={styles.muted}>
              {formatDateTime(shipment.createdAt, locale, 'dateTime')}
            </span>
          </span>
        );
      },
    },
    {
      key: 'city',
      title: t('columns.city'),
      render: (_, shipment) => localText(shipment.cityEn, shipment.cityUr, locale),
    },
    {
      key: 'courier',
      title: t('columns.courier'),
      render: (_, shipment) => (
        <span className={styles.stack}>
          <span>{shipment.courier.name}</span>
          {shipment.trackingNumber ? (
            <bdi dir="ltr" className={styles.muted}>
              {shipment.trackingNumber}
            </bdi>
          ) : null}
        </span>
      ),
    },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, shipment) => (
        <span className={styles.stack}>
          <span>
            <ShipmentStatusTag status={shipment.status} />
          </span>
          {shipment.status === 'BOOKING_FAILED' ? (
            <>
              <bdi>{shipment.lastBookingError}</bdi>
              <span className={styles.muted}>
                {t('attempts', { count: shipment.bookingAttempts })}
              </span>
            </>
          ) : null}
        </span>
      ),
    },
    {
      key: 'collect',
      title: t('columns.collect'),
      align: 'end',
      render: (_, shipment) => <bdi>{formatMoney(shipment.codAmount, locale)}</bdi>,
    },
    {
      key: 'packer',
      title: t('columns.packer'),
      render: (_, shipment) => <bdi>{shipment.bookedBy ?? '—'}</bdi>,
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, shipment) => (
        <Space wrap>
          {shipment.hasLabel ? <LabelButton shipmentId={shipment.id} /> : null}
          <ShipmentActions shipment={shipment} />
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <Tabs
        activeKey={tab}
        onChange={(key) => {
          setTab(key as typeof tab);
          setPage((now) => ({ ...now, page: 1 }));
        }}
        items={(['failed', 'all'] as const).map((key) => ({
          key,
          label: (
            <span>
              {t(`tabs.${key}`)}{' '}
              {key === 'failed' && waiting ? <Badge count={waiting} overflowCount={999} /> : null}
            </span>
          ),
        }))}
      />
      <ApiErrorAlert error={list.error} className={styles.alert} />
      <Table<ShipmentSummary>
        rowKey="id"
        columns={columns}
        dataSource={list.data?.items}
        loading={list.isFetching}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: <Empty description={tab === 'failed' ? t('emptyFailed') : t('empty')} />,
        }}
        pagination={{
          current: page.page,
          pageSize: page.pageSize,
          total: list.data?.meta.total ?? 0,
          showTotal: (total) => formatNumber(total, locale),
          onChange: (next, pageSize) => setPage({ page: next, pageSize }),
        }}
      />
    </>
  );
}
