'use client';

import {
  formatDateTime,
  formatNumber,
  FulfillmentIssueStatus,
  FulfillmentTaskStatus,
  type Locale,
  OrderStatus,
  Permission,
} from '@storeapp/shared';
import { App, Button, Card, Empty, Space, Timeline } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { TaskStatusTag } from '@/components/admin/task-status-tag';
import { usePermissions } from '@/components/admin/use-permissions';
import { useErrorText } from '@/components/common/use-error-text';
import {
  type FulfillmentIssue,
  type OrderFulfillment,
  type TaskSummary,
  useReleaseTaskMutation,
} from '@/features/fulfillment/fulfillment-api';
import { type AdminOrder } from '@/features/orders/admin-orders-api';
import styles from '../orders.module.scss';
import { AssignTaskModal } from './assign-task-modal';
import { ResolveIssueModal } from './resolve-issue-modal';

/** Who picked, checked and packed the order, and what could not be picked. */
export function FulfillmentCard({
  order,
  fulfillment,
}: {
  order: AdminOrder;
  fulfillment: OrderFulfillment;
}) {
  const t = useTranslations('admin.fulfillment');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const { has } = usePermissions();
  const [release, releasing] = useReleaseTaskMutation();
  const [assigning, setAssigning] = useState<TaskSummary | null>(null);
  const [resolving, setResolving] = useState<FulfillmentIssue | null>(null);
  const { tasks, issues } = fulfillment;
  const time = (iso: string) => formatDateTime(iso, locale, 'dateTime');
  const heading = (issue: FulfillmentIssue) =>
    t('order.issue', {
      quantity: formatNumber(issue.quantity, locale),
      sku: issue.sku,
      problem: t(`problem.${issue.type}`),
    });

  const actions = (task: TaskSummary) => {
    const claimed = task.status === FulfillmentTaskStatus.CLAIMED;
    if (!has(Permission.ORDERS_ASSIGN_TASKS)) return null;
    if (!claimed && task.status !== FulfillmentTaskStatus.WAITING) return null;
    return (
      <Space wrap>
        <Button size="small" onClick={() => setAssigning(task)}>
          {t('order.assign')}
        </Button>
        {claimed ? (
          <Button
            size="small"
            loading={releasing.isLoading}
            onClick={() =>
              void release({ id: task.id })
                .unwrap()
                .then(() => message.success(t('order.released')))
                .catch((err: unknown) => message.error(errorText(err)))
            }
          >
            {t('order.release')}
          </Button>
        ) : null}
      </Space>
    );
  };

  return (
    <Card title={t('order.title')}>
      {tasks.length ? (
        <Timeline
          items={tasks.map((task) => ({
            key: task.id,
            children: (
              <span className={styles.stack}>
                <span>
                  <strong>{t(`stage.${task.stage}`)}</strong> <TaskStatusTag status={task.status} />
                </span>
                <span className={styles.muted}>
                  {task.assignee ? <bdi>{task.assignee.fullName}</bdi> : null}
                  {task.assignee ? ' · ' : null}
                  {time(task.completedAt ?? task.claimedAt ?? task.createdAt)}
                </span>
                {actions(task)}
              </span>
            ),
          }))}
        />
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('order.empty')} />
      )}
      {issues.length ? (
        <div className={styles.options}>
          <strong>{t('order.issues')}</strong>
          {issues.map((issue) => (
            <div key={issue.id} className={styles.stack}>
              <bdi>{heading(issue)}</bdi>
              {issue.note ? <bdi>{issue.note}</bdi> : null}
              <span className={styles.muted}>
                {t('order.reported', {
                  name: issue.reportedBy ?? '—',
                  time: time(issue.createdAt),
                })}
              </span>
              {issue.resolution ? (
                <span>
                  {t(`resolve.past.${issue.resolution}`)}
                  {issue.resolutionNote ? (
                    <>
                      {': '}
                      <bdi>{issue.resolutionNote}</bdi>
                    </>
                  ) : null}
                </span>
              ) : null}
              {issue.status === FulfillmentIssueStatus.OPEN &&
              order.status === OrderStatus.ON_HOLD &&
              has(Permission.ORDERS_HOLD) ? (
                <span>
                  <Button type="primary" onClick={() => setResolving(issue)}>
                    {t('order.resolve')}
                  </Button>
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {assigning ? <AssignTaskModal task={assigning} onClose={() => setAssigning(null)} /> : null}
      {resolving ? (
        <ResolveIssueModal
          order={order}
          issue={resolving}
          title={heading(resolving)}
          onClose={() => setResolving(null)}
        />
      ) : null}
    </Card>
  );
}
