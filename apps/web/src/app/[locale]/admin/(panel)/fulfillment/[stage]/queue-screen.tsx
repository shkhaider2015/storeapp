'use client';

import {
  formatDateTime,
  formatNumber,
  type FulfillmentStage,
  type Locale,
  STAGE_RULES,
} from '@storeapp/shared';
import { App, Button, Card, Empty, Table, type TableProps, Tabs, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { TaskStatusTag } from '@/components/admin/task-status-tag';
import { usePermissions } from '@/components/admin/use-permissions';
import { useErrorText } from '@/components/common/use-error-text';
import {
  type QueueTask,
  useClaimTaskMutation,
  useStageQueueQuery,
} from '@/features/fulfillment/fulfillment-api';
import { stagePath, STAGES } from '@/features/fulfillment/stages';
import { Link, useRouter } from '@/i18n/navigation';
import styles from '../fulfillment.module.scss';

/** Others claim tasks all the time. */
const REFRESH_MS = 15_000;

/** What waits at a stage, and what this person has. Everything is one click from being worked on. */
export function QueueScreen({ stage }: { stage: FulfillmentStage }) {
  const t = useTranslations('admin.fulfillment');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { message } = App.useApp();
  const errorText = useErrorText();
  const { has } = usePermissions();
  const queue = useStageQueueQuery(stage, { pollingInterval: REFRESH_MS });
  const [claim, claiming] = useClaimTaskMutation();

  const take = async (task: QueueTask) => {
    try {
      await claim({ id: task.id }).unwrap();
      router.push(`/admin/fulfillment/tasks/${task.id}`);
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const base: NonNullable<TableProps<QueueTask>['columns']> = [
    {
      key: 'order',
      title: t('queue.order'),
      render: (_, task) => (
        <span className={styles.stack}>
          <strong>
            <bdi dir="ltr">{task.orderNumber}</bdi>
          </strong>
          {task.round > 1 ? (
            <span>
              <Tag color={task.mismatch ? 'error' : 'default'}>
                {task.mismatch
                  ? t('queue.mismatch')
                  : t('queue.again', { round: formatNumber(task.round, locale) })}
              </Tag>
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'items',
      title: t('queue.items'),
      render: (_, task) => t('queue.units', { units: task.units }),
    },
    {
      key: 'since',
      title: t('queue.since'),
      render: (_, task) => formatDateTime(task.createdAt, locale, 'dateTime'),
    },
  ];
  const status = {
    key: 'status',
    title: t('queue.status'),
    render: (_: unknown, task: QueueTask) => <TaskStatusTag status={task.status} />,
  };
  const table = (
    rows: QueueTask[] | undefined,
    columns: TableProps<QueueTask>['columns'],
    empty: string,
  ) => (
    <Table<QueueTask>
      rowKey="id"
      columns={columns}
      dataSource={rows}
      loading={queue.isLoading}
      pagination={false}
      scroll={{ x: 'max-content' }}
      locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={empty} /> }}
    />
  );
  const { data } = queue;

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <Tabs
        activeKey={stage}
        onChange={(key) => router.push(stagePath(key as FulfillmentStage))}
        items={STAGES.filter((s) => has(STAGE_RULES[s].permission)).map((s) => ({
          key: s,
          label: t(`stage.${s}`),
        }))}
      />
      <ApiErrorAlert error={queue.error} className={styles.alert} />
      <div className={styles.column}>
        <Card title={t('queue.mine')}>
          {table(
            data?.mine,
            [
              ...base,
              status,
              {
                key: 'actions',
                title: t('queue.actions'),
                render: (_, task) => (
                  <Link
                    href={`/admin/fulfillment/tasks/${task.id}`}
                    aria-label={t('queue.openNamed', { number: task.orderNumber })}
                  >
                    {t('queue.open')}
                  </Link>
                ),
              },
            ],
            t('queue.mineEmpty'),
          )}
        </Card>
        <Card title={t('queue.waiting', { count: formatNumber(data?.waitingTotal ?? 0, locale) })}>
          {table(
            data?.waiting,
            [
              ...base,
              {
                key: 'actions',
                title: t('queue.actions'),
                render: (_, task) =>
                  task.barred ? (
                    <span className={styles.muted}>{t('queue.barred')}</span>
                  ) : (
                    <Button
                      type="primary"
                      size="large"
                      aria-label={t('queue.claimNamed', { number: task.orderNumber })}
                      loading={claiming.isLoading && claiming.originalArgs?.id === task.id}
                      onClick={() => void take(task)}
                    >
                      {t('queue.claim')}
                    </Button>
                  ),
              },
            ],
            t('queue.waitingEmpty'),
          )}
        </Card>
        {data?.others.length ? (
          <Card title={t('queue.others')}>
            {table(
              data.others,
              [
                ...base,
                status,
                {
                  key: 'who',
                  title: t('queue.who'),
                  render: (_, task) => <bdi>{task.assignee?.fullName ?? '—'}</bdi>,
                },
              ],
              '',
            )}
          </Card>
        ) : null}
      </div>
    </>
  );
}
