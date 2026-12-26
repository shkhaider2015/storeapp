'use client';

import {
  CouponRedemptionStatus,
  formatDateTime,
  formatMoney,
  Limits,
  type Locale,
} from '@storeapp/shared';
import { Drawer, Empty, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import {
  type CouponRedemption,
  type CouponSummary,
  useCouponRedemptionsQuery,
} from '@/features/coupons/coupons-api';
import styles from './coupons.module.scss';

/** The orders that used a coupon. Orders cancelled before delivery give the use back. */
export function RedemptionsDrawer({
  coupon,
  onClose,
}: {
  coupon: CouponSummary | null;
  onClose: () => void;
}) {
  const t = useTranslations('admin.coupons.uses');
  return (
    <Drawer
      open={coupon !== null}
      onClose={onClose}
      destroyOnHidden
      size={640}
      title={coupon ? t('title', { code: coupon.code }) : undefined}
    >
      {coupon ? <Redemptions couponId={coupon.id} /> : null}
    </Drawer>
  );
}

function Redemptions({ couponId }: { couponId: string }) {
  const t = useTranslations('admin.coupons.uses');
  const locale = useLocale() as Locale;
  const [page, setPage] = useState(1);
  const pageSize = Limits.PAGE_SIZE_DEFAULT;
  const { data, isFetching, error } = useCouponRedemptionsQuery({ id: couponId, page, pageSize });
  const columns: TableProps<CouponRedemption>['columns'] = [
    {
      key: 'time',
      title: t('columns.time'),
      render: (_, r) => formatDateTime(r.createdAt, locale, 'dateTime'),
    },
    {
      key: 'phone',
      title: t('columns.phone'),
      render: (_, r) => <bdi dir="ltr">{r.phoneMasked}</bdi>,
    },
    {
      key: 'discount',
      title: t('columns.discount'),
      render: (_, r) => <bdi>{formatMoney(r.discountAmount, locale)}</bdi>,
    },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, r) => (
        <Tag color={r.status === CouponRedemptionStatus.ACTIVE ? 'success' : undefined}>
          {t(`status.${r.status}`)}
        </Tag>
      ),
    },
  ];
  return (
    <>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<CouponRedemption>
        rowKey="id"
        columns={columns}
        dataSource={data?.items}
        loading={isFetching}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t('empty')} /> }}
        pagination={{
          current: page,
          pageSize,
          total: data?.meta.total ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
      />
    </>
  );
}
