'use client';

import { FulfillmentStage, FulfillmentTaskStatus } from '@storeapp/shared';
import { Alert, App, Button, Result, Skeleton, Space } from 'antd';
import { useTranslations } from 'next-intl';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { TaskStatusTag } from '@/components/admin/task-status-tag';
import { useErrorText } from '@/components/common/use-error-text';
import { useMeQuery } from '@/features/auth/auth-api';
import {
  useClaimTaskMutation,
  useReleaseTaskMutation,
  useTaskQuery,
} from '@/features/fulfillment/fulfillment-api';
import { stagePath } from '@/features/fulfillment/stages';
import { Link, useRouter } from '@/i18n/navigation';
import styles from '../../fulfillment.module.scss';
import { ChecklistCard } from './checklist-card';
import { PackingWork } from './packing-work';

/** One task: the list to pick or check, or the parcels to pack. */
export function TaskScreen({ id }: { id: string }) {
  const t = useTranslations('admin.fulfillment');
  const router = useRouter();
  const { message } = App.useApp();
  const errorText = useErrorText();
  const { data: me } = useMeQuery();
  const { data: task, error, isLoading } = useTaskQuery(id);
  const [claim, claiming] = useClaimTaskMutation();
  const [release, releasing] = useReleaseTaskMutation();

  if (isLoading) return <Skeleton active />;
  if (!task) {
    return (
      <Result
        status="404"
        title={t('task.notFound')}
        extra={
          <>
            <ApiErrorAlert error={error} />
            <Link href="/admin/fulfillment">{t('task.back')}</Link>
          </>
        }
      />
    );
  }

  const { status, stage, assignee } = task;
  const queue = stagePath(stage);
  const mine = assignee?.id === me?.id;
  const working = mine && status === FulfillmentTaskStatus.CLAIMED;
  const run = async (action: Promise<unknown>) => {
    try {
      await action;
      return true;
    } catch (err) {
      void message.error(errorText(err));
      return false;
    }
  };
  const done = () => {
    void message.success(t(`task.completed.${stage}`));
    router.push(queue);
  };

  const notice =
    status === FulfillmentTaskStatus.BLOCKED ? (
      <Alert type="warning" showIcon title={t('task.blocked')} />
    ) : status === FulfillmentTaskStatus.CLAIMED && !mine ? (
      <Alert type="info" showIcon title={t('task.others', { name: assignee?.fullName ?? '—' })} />
    ) : status !== FulfillmentTaskStatus.WAITING && !working ? (
      <Alert type="info" showIcon title={t('task.ended')} />
    ) : null;

  return (
    <>
      <PageHeader
        title={
          <Space wrap size="middle">
            <bdi dir="ltr">{task.orderNumber}</bdi>
            {t(`stage.${stage}`)}
            <TaskStatusTag status={status} />
          </Space>
        }
        actions={
          <Space wrap>
            {status === FulfillmentTaskStatus.WAITING ? (
              <Button
                type="primary"
                size="large"
                disabled={task.barred}
                loading={claiming.isLoading}
                onClick={() => void run(claim({ id }).unwrap())}
              >
                {t('task.claim')}
              </Button>
            ) : null}
            {working ? (
              <Button
                loading={releasing.isLoading}
                onClick={() =>
                  void run(release({ id }).unwrap()).then((released) => {
                    if (!released) return;
                    void message.success(t('task.released'));
                    router.push(queue);
                  })
                }
              >
                {t('task.release')}
              </Button>
            ) : null}
          </Space>
        }
      />
      <Space direction="vertical" className={styles.alert}>
        <Link href={queue}>{t('task.back')}</Link>
        {task.barred && status === FulfillmentTaskStatus.WAITING ? (
          <Alert type="warning" showIcon title={t('queue.barred')} />
        ) : null}
        {notice}
        {task.mismatch ? (
          <Alert
            type="error"
            showIcon
            title={t('task.sentBack')}
            description={task.mismatchNote ? <bdi>{task.mismatchNote}</bdi> : undefined}
          />
        ) : null}
      </Space>
      {stage === FulfillmentStage.PACK ? (
        <PackingWork task={task} working={working} onDone={done} />
      ) : (
        <ChecklistCard
          task={task}
          working={working}
          onDone={done}
          onSentBack={() => router.push(queue)}
        />
      )}
    </>
  );
}
