'use client';

import { PlusOutlined } from '@ant-design/icons';
import {
  formatDateTime,
  formatNumber,
  Limits,
  type Locale,
  PhoneRiskStatus,
  RiskRules,
} from '@storeapp/shared';
import { toPkMobile } from '@storeapp/shared/phone';
import { Alert, Button, Empty, Input, Select, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import {
  type PhoneRiskListQuery,
  type PhoneRiskProfile,
  useFindPhoneRiskQuery,
  usePhoneRisksQuery,
} from '@/features/risk/phone-risk-api';
import styles from './phone-risk.module.scss';
import { PhoneStatusModal, type PhoneStatusTarget } from './phone-status-modal';

const STATUS_COLOR: Partial<Record<PhoneRiskStatus, string>> = {
  [PhoneRiskStatus.FLAGGED]: 'warning',
  [PhoneRiskStatus.BLOCKED]: 'error',
};

/** Phone numbers with their COD history; block, flag or clear one. */
export function PhoneRiskScreen() {
  const t = useTranslations('admin.phoneRisk');
  const locale = useLocale() as Locale;
  const [query, setQuery] = useState<PhoneRiskListQuery>({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
  });
  /** A whole number that was searched for; null = the list. */
  const [phone, setPhone] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const list = usePhoneRisksQuery(query, { skip: phone !== null });
  const found = useFindPhoneRiskQuery(phone ?? '', { skip: phone === null });
  const [editing, setEditing] = useState<PhoneStatusTarget | null>(null);
  const current = phone === null ? list : found;
  const items = phone === null ? list.data?.items : found.currentData;
  const filter = (patch: Partial<PhoneRiskListQuery>) =>
    setQuery((now) => ({ ...now, ...patch, page: 1 }));

  const search = (text: string) => {
    const value = text.trim();
    const e164 = value ? toPkMobile(value) : null;
    setInvalid(Boolean(value) && e164 === null);
    setPhone(e164);
  };

  const columns: TableProps<PhoneRiskProfile>['columns'] = [
    {
      key: 'phone',
      title: t('columns.phone'),
      render: (_, profile) => <bdi dir="ltr">{profile.phone}</bdi>,
    },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, { status }) => <Tag color={STATUS_COLOR[status]}>{t(`status.${status}`)}</Tag>,
    },
    {
      key: 'orders',
      title: t('columns.orders'),
      align: 'end',
      render: (_, profile) => formatNumber(profile.codOrders, locale),
    },
    {
      key: 'delivered',
      title: t('columns.delivered'),
      align: 'end',
      render: (_, profile) => formatNumber(profile.delivered, locale),
    },
    {
      key: 'failed',
      title: t('columns.failed'),
      align: 'end',
      render: (_, profile) => {
        const failed = profile.refused + profile.returnedRto;
        return (
          <>
            {formatNumber(failed, locale)}
            {failed ? (
              <span className={styles.muted}>
                {' '}
                (<bdi dir="ltr">{profile.refusalPercent}%</bdi>)
              </span>
            ) : null}
          </>
        );
      },
    },
    {
      key: 'cancelled',
      title: t('columns.cancelled'),
      align: 'end',
      render: (_, profile) => formatNumber(profile.cancelled, locale),
    },
    {
      key: 'unreachable',
      title: t('columns.unreachable'),
      align: 'end',
      render: (_, profile) => formatNumber(profile.unreachable, locale),
    },
    {
      key: 'reason',
      title: t('columns.reason'),
      render: (_, { reason, statusSetBy, statusSetAt }) => (
        <span className={styles.stack}>
          {reason ? <bdi>{reason}</bdi> : null}
          {statusSetBy && statusSetAt ? (
            <span className={styles.muted}>
              {t('by', {
                name: statusSetBy,
                time: formatDateTime(statusSetAt, locale, 'dateTime'),
              })}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, profile) => (
        <Button
          size="small"
          aria-label={t('actions.changeNamed', { phone: profile.phone })}
          onClick={() => setEditing(profile)}
        >
          {t('actions.change')}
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
            type="primary"
            icon={<PlusOutlined />}
            onClick={() =>
              setEditing({ phone: phone ?? '', status: PhoneRiskStatus.BLOCKED, reason: null })
            }
          >
            {t('actions.set')}
          </Button>
        }
      />
      <div className={styles.filters}>
        <Input.Search
          allowClear
          className={styles.search}
          placeholder={t('filters.phone')}
          aria-label={t('filters.phone')}
          status={invalid ? 'error' : undefined}
          onSearch={search}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.status')}
          aria-label={t('filters.status')}
          disabled={phone !== null}
          value={query.status}
          onChange={(status) => filter({ status })}
          options={Object.values(PhoneRiskStatus).map((status) => ({
            value: status,
            label: t(`status.${status}`),
          }))}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.refusals')}
          aria-label={t('filters.refusals')}
          disabled={phone !== null}
          value={query.minRefusalPercent}
          onChange={(minRefusalPercent) => filter({ minRefusalPercent })}
          options={[RiskRules.REFUSAL_PERCENT, 50, 75].map((percent) => ({
            value: percent,
            label: t('filters.atLeast', { percent }),
          }))}
        />
      </div>
      {invalid ? (
        <Alert type="error" showIcon title={t('invalidPhone')} className={styles.alert} />
      ) : null}
      <ApiErrorAlert error={current.error} className={styles.alert} />
      <Table<PhoneRiskProfile>
        rowKey="phone"
        columns={columns}
        dataSource={items}
        loading={current.isFetching}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t(phone ? 'notKnown' : 'empty')} /> }}
        pagination={
          phone === null && {
            current: query.page,
            pageSize: query.pageSize,
            total: list.data?.meta.total ?? 0,
            showSizeChanger: true,
            pageSizeOptions: [10, Limits.PAGE_SIZE_DEFAULT, 50, Limits.PAGE_SIZE_MAX],
            onChange: (page, pageSize) => setQuery((now) => ({ ...now, page, pageSize })),
          }
        }
      />
      <PhoneStatusModal target={editing} onClose={() => setEditing(null)} />
    </>
  );
}
