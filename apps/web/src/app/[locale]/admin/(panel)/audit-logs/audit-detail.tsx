'use client';

import { type Locale, formatDateTime } from '@storeapp/shared';
import { Descriptions, Drawer, Empty, Spin, Table, Typography } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { useAuditLogQuery } from '@/features/audit/audit-api';
import styles from './audit.module.scss';

interface DiffRow {
  field: string;
  before: unknown;
  after: unknown;
}

const show = (value: unknown) =>
  value === null || value === undefined
    ? '—'
    : typeof value === 'string'
      ? value
      : JSON.stringify(value);

/** One audit entry: who, when, from where, and the field-level change. */
export function AuditDetailDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const t = useTranslations('admin.audit');
  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      destroyOnHidden
      size={720}
      title={t('detail.title')}
    >
      {id ? <AuditDetail id={id} /> : null}
    </Drawer>
  );
}

function AuditDetail({ id }: { id: string }) {
  const t = useTranslations('admin.audit');
  const tActor = useTranslations('admin.audit.actorType');
  const locale = useLocale() as Locale;
  const { data: entry, isLoading, error } = useAuditLogQuery(id);

  if (isLoading) return <Spin />;
  if (!entry) return <ApiErrorAlert error={error} />;

  const diff = Object.entries(
    (entry.diff ?? {}) as Record<string, { before?: unknown; after?: unknown }>,
  ).map(([field, change]): DiffRow => ({ field, before: change?.before, after: change?.after }));
  const ltr = (value: string | null) => (value ? <bdi dir="ltr">{value}</bdi> : '—');

  return (
    <>
      <Descriptions
        column={1}
        size="small"
        bordered
        items={[
          {
            key: 'time',
            label: t('columns.time'),
            children: formatDateTime(entry.createdAt, locale, 'dateTimeSeconds'),
          },
          {
            key: 'actor',
            label: t('columns.actor'),
            children: entry.actorName ?? tActor(entry.actorType),
          },
          { key: 'actorType', label: t('detail.actorType'), children: tActor(entry.actorType) },
          {
            key: 'roles',
            label: t('detail.roles'),
            children: ltr(entry.actorRoles.join(', ') || null),
          },
          { key: 'action', label: t('columns.action'), children: ltr(entry.action) },
          { key: 'entityType', label: t('detail.entityType'), children: ltr(entry.entityType) },
          { key: 'entityId', label: t('detail.entityId'), children: ltr(entry.entityId) },
          { key: 'ip', label: t('columns.ip'), children: ltr(entry.ip) },
          { key: 'userAgent', label: t('detail.userAgent'), children: ltr(entry.userAgent) },
          { key: 'requestId', label: t('detail.requestId'), children: ltr(entry.requestId) },
        ]}
      />
      <Typography.Title level={5} className={styles.heading}>
        {t('detail.changes')}
      </Typography.Title>
      {diff.length ? (
        <Table<DiffRow>
          rowKey="field"
          size="small"
          pagination={false}
          dataSource={diff}
          scroll={{ x: 'max-content' }}
          columns={[
            {
              key: 'field',
              title: t('detail.field'),
              render: (_, row) => <bdi dir="ltr">{row.field}</bdi>,
            },
            {
              key: 'before',
              title: t('detail.before'),
              render: (_, row) => (
                <bdi dir="ltr" className={styles.value}>
                  {show(row.before)}
                </bdi>
              ),
            },
            {
              key: 'after',
              title: t('detail.after'),
              render: (_, row) => (
                <bdi dir="ltr" className={styles.value}>
                  {show(row.after)}
                </bdi>
              ),
            },
          ]}
        />
      ) : (
        <Empty description={t('detail.noChanges')} />
      )}
      {Object.keys(entry.metadata).length ? (
        <>
          <Typography.Title level={5} className={styles.heading}>
            {t('detail.metadata')}
          </Typography.Title>
          <pre dir="ltr" className={styles.json}>
            {JSON.stringify(entry.metadata, null, 2)}
          </pre>
        </>
      ) : null}
    </>
  );
}
