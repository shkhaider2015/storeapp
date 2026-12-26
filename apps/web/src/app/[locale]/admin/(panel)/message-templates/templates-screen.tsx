'use client';

import { Button, Table, type TableProps, Tag } from 'antd';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import {
  type MessageTemplate,
  useMessageTemplatesQuery,
} from '@/features/messaging/message-templates-api';
import { TemplateDrawer } from './template-drawer';
import styles from './templates.module.scss';

/** The messages customers get, one row per message, channel and language. */
export function TemplatesScreen() {
  const t = useTranslations('admin.messageTemplates');
  const tLocale = useTranslations('common.locale.name');
  const { data: templates, isFetching, error } = useMessageTemplatesQuery();
  const [editing, setEditing] = useState<MessageTemplate | null>(null);

  const columns: TableProps<MessageTemplate>['columns'] = [
    { key: 'event', title: t('columns.event'), render: (_, row) => t(`event.${row.event}`) },
    {
      key: 'channel',
      title: t('columns.channel'),
      render: (_, row) => t(`channel.${row.channel}`),
    },
    { key: 'locale', title: t('columns.language'), render: (_, row) => tLocale(row.locale) },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, row) => (
        <Tag color={row.isActive ? 'success' : 'default'}>
          {row.isActive ? t('active') : t('inactive')}
        </Tag>
      ),
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, row) => (
        <Button
          size="small"
          aria-label={t('editNamed', {
            event: t(`event.${row.event}`),
            channel: t(`channel.${row.channel}`),
            language: tLocale(row.locale),
          })}
          onClick={() => setEditing(row)}
        >
          {t('edit')}
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<MessageTemplate>
        rowKey="id"
        columns={columns}
        dataSource={templates}
        loading={isFetching}
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
      <TemplateDrawer template={editing} onClose={() => setEditing(null)} />
    </>
  );
}
