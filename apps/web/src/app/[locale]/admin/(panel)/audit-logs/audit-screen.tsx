'use client';

import { DownloadOutlined } from '@ant-design/icons';
import { formatDateTime, type Locale, Permission } from '@storeapp/shared';
import { Button, DatePicker, Input, Select, Table, type TableProps } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { PermissionGate } from '@/components/admin/permission-gate';
import {
  type AuditLogSummary,
  auditExportUrl,
  useAuditLogsInfiniteQuery,
} from '@/features/audit/audit-api';
import { useLazyMeQuery } from '@/features/auth/auth-api';
import { AuditDetailDrawer } from './audit-detail';
import { ACTOR_TYPES, type AuditFilterValues, toAuditQuery } from './audit-filters';
import styles from './audit.module.scss';

const DAY = 'YYYY-MM-DD';

/** Append-only audit trail: filter, page with a cursor, open an entry, export CSV. */
export function AuditScreen() {
  const t = useTranslations('admin.audit');
  const tActor = useTranslations('admin.audit.actorType');
  const locale = useLocale() as Locale;
  const [draft, setDraft] = useState<AuditFilterValues>({});
  const [filters, setFilters] = useState<AuditFilterValues>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useMemo(() => toAuditQuery(filters), [filters]);
  const { data, error, isFetching, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useAuditLogsInfiniteQuery(query);
  const items = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
  const [checkSession] = useLazyMeQuery();

  const exportCsv = async () => {
    // A plain download can't refresh the session: make sure it's fresh first.
    await checkSession()
      .unwrap()
      .catch(() => undefined);
    window.location.assign(auditExportUrl(query));
  };

  const columns: TableProps<AuditLogSummary>['columns'] = [
    {
      key: 'time',
      title: t('columns.time'),
      render: (_, row) => formatDateTime(row.createdAt, locale, 'dateTimeSeconds'),
    },
    {
      key: 'actor',
      title: t('columns.actor'),
      render: (_, row) => (
        <div>
          <div>{row.actorName ?? tActor(row.actorType)}</div>
          {row.actorRoles.length ? (
            <small className={styles.muted}>{row.actorRoles.join(', ')}</small>
          ) : null}
        </div>
      ),
    },
    {
      key: 'action',
      title: t('columns.action'),
      render: (_, row) => (
        <bdi dir="ltr" className={styles.code}>
          {row.action}
        </bdi>
      ),
    },
    {
      key: 'entity',
      title: t('columns.entity'),
      render: (_, row) =>
        row.entityType ? (
          <bdi dir="ltr" className={styles.code}>
            {row.entityType}
            {row.entityId ? ` ${row.entityId.slice(0, 8)}` : ''}
          </bdi>
        ) : null,
    },
    {
      key: 'ip',
      title: t('columns.ip'),
      render: (_, row) => (row.ip ? <bdi dir="ltr">{row.ip}</bdi> : null),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <PermissionGate any={[Permission.AUDIT_EXPORT]}>
            <Button icon={<DownloadOutlined />} onClick={() => void exportCsv()}>
              {t('export')}
            </Button>
          </PermissionGate>
        }
      />
      <form
        className={styles.filters}
        onSubmit={(event) => {
          event.preventDefault();
          setFilters(draft);
        }}
      >
        <DatePicker.RangePicker
          aria-label={t('filters.dates')}
          allowEmpty={[true, true]}
          onChange={(dates) =>
            setDraft((current) => ({
              ...current,
              fromDay: dates?.[0]?.format(DAY),
              toDay: dates?.[1]?.format(DAY),
            }))
          }
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.actorType')}
          aria-label={t('filters.actorType')}
          value={draft.actorType}
          onChange={(actorType) => setDraft((current) => ({ ...current, actorType }))}
          options={ACTOR_TYPES.map((type) => ({ value: type, label: tActor(type) }))}
        />
        <Input
          allowClear
          className={styles.input}
          placeholder={t('filters.action')}
          aria-label={t('filters.action')}
          dir="ltr"
          value={draft.action}
          onChange={(event) => setDraft((current) => ({ ...current, action: event.target.value }))}
        />
        <Input
          allowClear
          className={styles.input}
          placeholder={t('filters.entityType')}
          aria-label={t('filters.entityType')}
          dir="ltr"
          value={draft.entityType}
          onChange={(event) =>
            setDraft((current) => ({ ...current, entityType: event.target.value }))
          }
        />
        <Input
          allowClear
          className={styles.input}
          placeholder={t('filters.entityId')}
          aria-label={t('filters.entityId')}
          dir="ltr"
          value={draft.entityId}
          onChange={(event) =>
            setDraft((current) => ({ ...current, entityId: event.target.value }))
          }
        />
        <Button type="primary" htmlType="submit">
          {t('filters.apply')}
        </Button>
      </form>
      <p className={styles.muted}>{t('timeZoneNote')}</p>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<AuditLogSummary>
        rowKey="id"
        columns={columns}
        dataSource={items}
        loading={isFetching && !isFetchingNextPage}
        pagination={false}
        scroll={{ x: 'max-content' }}
        onRow={(row) => ({
          onClick: () => setOpenId(row.id),
          onKeyDown: (event) => {
            if (event.key === 'Enter') setOpenId(row.id);
          },
          tabIndex: 0,
          className: styles.row,
        })}
      />
      {hasNextPage ? (
        <div className={styles.more}>
          <Button loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {t('loadMore')}
          </Button>
        </div>
      ) : null}
      <AuditDetailDrawer id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
