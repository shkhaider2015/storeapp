'use client';

import {
  formatDateTime,
  formatMoney,
  formatNumber,
  Limits,
  type Locale,
  OrderAdminLimits,
  PaymentMethod,
  PaymentStatus,
} from '@storeapp/shared';
import {
  Alert,
  Badge,
  DatePicker,
  Empty,
  Input,
  Select,
  Table,
  type TableProps,
  Tabs,
  Tag,
} from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { OrderStatusTag, PaymentStatusTag } from '@/components/admin/order-status-tag';
import { PageHeader } from '@/components/admin/page-header';
import {
  type AdminOrderSearch,
  type AdminOrderSummary,
  useAdminOrdersQuery,
  useOrderQueueCountsQuery,
} from '@/features/orders/admin-orders-api';
import { Link } from '@/i18n/navigation';
import { ORDER_QUEUES, type OrderQueue, queueFilter } from './order-queues';
import styles from './orders.module.scss';

const DAY = 'YYYY-MM-DD';

interface Filters {
  q?: string;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  from?: string;
  to?: string;
}

/** Orders by queue, the newest first; search by number, phone, name or email. */
export function OrdersScreen() {
  const t = useTranslations('admin.orders');
  const locale = useLocale() as Locale;
  const [queue, setQueue] = useState<OrderQueue>('toConfirm');
  const [filters, setFilters] = useState<Filters>({});
  const [page, setPage] = useState<{ page: number; pageSize: number }>({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
  });
  const [tooShort, setTooShort] = useState(false);
  const search: AdminOrderSearch = { ...page, ...queueFilter(queue), ...filters };
  const list = useAdminOrdersQuery(search);
  const counts = useOrderQueueCountsQuery();
  const filter = (patch: Filters) => {
    setFilters((now) => ({ ...now, ...patch }));
    setPage((now) => ({ ...now, page: 1 }));
  };

  const count: Partial<Record<OrderQueue, number>> = counts.data
    ? {
        toConfirm: counts.data.toConfirm,
        review: counts.data.flagged,
        onHold: counts.data.onHold,
        awaitingPayment: counts.data.awaitingPayment,
      }
    : {};

  const columns: TableProps<AdminOrderSummary>['columns'] = [
    {
      key: 'number',
      title: t('columns.number'),
      render: (_, order) => (
        <span className={styles.stack}>
          <Link href={`/admin/orders/${order.id}`}>
            <bdi dir="ltr">{order.orderNumber}</bdi>
          </Link>
          <span className={styles.muted}>{formatDateTime(order.placedAt, locale, 'dateTime')}</span>
        </span>
      ),
    },
    {
      key: 'customer',
      title: t('columns.customer'),
      render: (_, order) => (
        <span className={styles.stack}>
          <bdi>{order.contactName}</bdi>
          <bdi dir="ltr" className={styles.muted}>
            {order.contactPhoneE164}
          </bdi>
        </span>
      ),
    },
    {
      key: 'city',
      title: t('columns.city'),
      render: (_, order) => (locale === 'ur' ? order.cityUr : order.cityEn),
    },
    {
      key: 'items',
      title: t('columns.items'),
      align: 'end',
      render: (_, order) => formatNumber(order.itemCount, locale),
    },
    {
      key: 'total',
      title: t('columns.total'),
      align: 'end',
      render: (_, order) => <bdi>{formatMoney(order.total, locale)}</bdi>,
    },
    {
      key: 'payment',
      title: t('columns.payment'),
      render: (_, order) => (
        <span className={styles.stack}>
          <span>{t(`method.${order.paymentMethod}`)}</span>
          <PaymentStatusTag status={order.paymentStatus} />
        </span>
      ),
    },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, order) => (
        <span className={styles.stack}>
          <OrderStatusTag status={order.status} />
          {order.requiresManualReview ? <Tag color="error">{t('needsReview')}</Tag> : null}
        </span>
      ),
    },
    {
      key: 'courier',
      title: t('columns.courier'),
      render: (_, order) => order.courier?.name ?? <span className={styles.muted}>—</span>,
    },
  ];

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <Tabs
        activeKey={queue}
        onChange={(key) => {
          setQueue(key as OrderQueue);
          setPage((now) => ({ ...now, page: 1 }));
        }}
        items={ORDER_QUEUES.map((key) => ({
          key,
          label: (
            <span>
              {t(`queue.${key}`)}{' '}
              {count[key] ? <Badge count={count[key]} overflowCount={999} /> : null}
            </span>
          ),
        }))}
      />
      <div className={styles.filters}>
        <Input.Search
          allowClear
          className={styles.search}
          placeholder={t('filters.search')}
          aria-label={t('filters.search')}
          status={tooShort ? 'error' : undefined}
          onSearch={(text) => {
            const q = text.trim();
            const short = q.length > 0 && q.length < OrderAdminLimits.SEARCH_MIN;
            setTooShort(short);
            if (!short) filter({ q: q || undefined });
          }}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.method')}
          aria-label={t('filters.method')}
          value={filters.paymentMethod}
          onChange={(paymentMethod) => filter({ paymentMethod })}
          options={Object.values(PaymentMethod).map((value) => ({
            value,
            label: t(`method.${value}`),
          }))}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.paymentStatus')}
          aria-label={t('filters.paymentStatus')}
          value={filters.paymentStatus}
          onChange={(paymentStatus) => filter({ paymentStatus })}
          options={Object.values(PaymentStatus).map((value) => ({
            value,
            label: t(`paymentStatus.${value}`),
          }))}
        />
        <DatePicker.RangePicker
          aria-label={t('filters.placed')}
          allowEmpty={[true, true]}
          onChange={(dates) =>
            filter({ from: dates?.[0]?.format(DAY), to: dates?.[1]?.format(DAY) })
          }
        />
      </div>
      {tooShort ? (
        <Alert
          type="error"
          showIcon
          className={styles.alert}
          title={t('filters.tooShort', { min: OrderAdminLimits.SEARCH_MIN })}
        />
      ) : null}
      <ApiErrorAlert error={list.error} className={styles.alert} />
      <Table<AdminOrderSummary>
        rowKey="id"
        columns={columns}
        dataSource={list.data?.items}
        loading={list.isFetching}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t('empty')} /> }}
        pagination={{
          current: page.page,
          pageSize: page.pageSize,
          total: list.data?.meta.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, Limits.PAGE_SIZE_DEFAULT, 50, Limits.PAGE_SIZE_MAX],
          onChange: (next, pageSize) => setPage({ page: next, pageSize }),
        }}
      />
    </>
  );
}
