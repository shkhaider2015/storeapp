'use client';

import { PlusOutlined } from '@ant-design/icons';
import {
  bpsToPercentInput,
  CouponState,
  CouponType,
  formatDateTime,
  formatMoney,
  formatNumber,
  Limits,
  type Locale,
} from '@storeapp/shared';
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
import { PageHeader } from '@/components/admin/page-header';
import { useErrorText } from '@/components/common/use-error-text';
import {
  type CouponListQuery,
  type CouponSummary,
  useCouponsQuery,
  useDeleteCouponMutation,
} from '@/features/coupons/coupons-api';
import { CouponDrawer } from './coupon-drawer';
import styles from './coupons.module.scss';
import { RedemptionsDrawer } from './redemptions-drawer';

const STATE_COLOR: Partial<Record<CouponState, string>> = {
  [CouponState.ACTIVE]: 'success',
  [CouponState.SCHEDULED]: 'processing',
  [CouponState.USED_UP]: 'warning',
};

/** Discount codes: list, create, edit, delete and who used them. */
export function CouponsScreen() {
  const t = useTranslations('admin.coupons');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const [query, setQuery] = useState<CouponListQuery>({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
  });
  const { data, isFetching, error } = useCouponsQuery(query);
  const [deleteCoupon] = useDeleteCouponMutation();
  /** A coupon's id, 'new', or null while closed. */
  const [editing, setEditing] = useState<string | null>(null);
  const [usesOf, setUsesOf] = useState<CouponSummary | null>(null);
  const filter = (patch: Partial<CouponListQuery>) =>
    setQuery((current) => ({ ...current, ...patch, page: 1 }));

  const remove = async ({ id, version }: CouponSummary) => {
    try {
      await deleteCoupon({ id, version }).unwrap();
      void message.success(t('deleted'));
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const discount = ({ type, value, maxDiscount }: CouponSummary) => {
    if (type === CouponType.FREE_SHIPPING) return t('type.FREE_SHIPPING');
    if (type === CouponType.FIXED) return <bdi>{formatMoney(value, locale)}</bdi>;
    return (
      <span className={styles.stack}>
        <bdi dir="ltr">{`${bpsToPercentInput(value)}%`}</bdi>
        {maxDiscount ? (
          <span className={styles.muted}>
            {t('upTo', { amount: formatMoney(maxDiscount, locale) })}
          </span>
        ) : null}
      </span>
    );
  };

  const period = ({ startsAt, endsAt }: CouponSummary) => {
    if (!startsAt && !endsAt) return t('always');
    return (
      <span className={styles.stack}>
        {startsAt ? (
          <span>{t('from', { time: formatDateTime(startsAt, locale, 'dateTime') })}</span>
        ) : null}
        {endsAt ? (
          <span>{t('until', { time: formatDateTime(endsAt, locale, 'dateTime') })}</span>
        ) : null}
      </span>
    );
  };

  const columns: TableProps<CouponSummary>['columns'] = [
    {
      key: 'code',
      title: t('columns.code'),
      render: (_, c) => (
        <span className={styles.stack}>
          <strong>
            <bdi dir="ltr">{c.code}</bdi>
          </strong>
          {c.description ? <span className={styles.muted}>{c.description}</span> : null}
        </span>
      ),
    },
    { key: 'discount', title: t('columns.discount'), render: (_, c) => discount(c) },
    { key: 'period', title: t('columns.period'), render: (_, c) => period(c) },
    {
      key: 'used',
      title: t('columns.used'),
      render: (_, c) =>
        c.usageLimitTotal === null
          ? formatNumber(c.timesUsed, locale)
          : t('usedOf', {
              used: formatNumber(c.timesUsed, locale),
              limit: formatNumber(c.usageLimitTotal, locale),
            }),
    },
    {
      key: 'state',
      title: t('columns.state'),
      render: (_, c) => <Tag color={STATE_COLOR[c.state]}>{t(`state.${c.state}`)}</Tag>,
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, c) => (
        <Space size={4}>
          <Button
            size="small"
            aria-label={t('actions.editNamed', { code: c.code })}
            onClick={() => setEditing(c.id)}
          >
            {t('actions.edit')}
          </Button>
          <Button
            size="small"
            aria-label={t('actions.usesNamed', { code: c.code })}
            onClick={() => setUsesOf(c)}
          >
            {t('actions.uses')}
          </Button>
          <Popconfirm
            title={t('confirmDelete', { code: c.code })}
            okText={t('actions.delete')}
            cancelText={t('actions.cancel')}
            okButtonProps={{ danger: true }}
            onConfirm={() => remove(c)}
          >
            <Button size="small" danger aria-label={t('actions.deleteNamed', { code: c.code })}>
              {t('actions.delete')}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing('new')}>
            {t('actions.create')}
          </Button>
        }
      />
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
          placeholder={t('filters.state')}
          aria-label={t('filters.state')}
          value={query.state}
          onChange={(state) => filter({ state })}
          options={Object.values(CouponState).map((state) => ({
            value: state,
            label: t(`state.${state}`),
          }))}
        />
      </div>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<CouponSummary>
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
      <CouponDrawer editing={editing} onClose={() => setEditing(null)} />
      <RedemptionsDrawer coupon={usesOf} onClose={() => setUsesOf(null)} />
    </>
  );
}
