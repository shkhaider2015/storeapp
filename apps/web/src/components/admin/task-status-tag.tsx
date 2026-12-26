'use client';

import { type FulfillmentTaskStatus } from '@storeapp/shared';
import { Tag } from 'antd';
import { useTranslations } from 'next-intl';

const COLOR: Record<FulfillmentTaskStatus, string> = {
  WAITING: 'warning',
  CLAIMED: 'processing',
  DONE: 'success',
  REJECTED: 'error',
  BLOCKED: 'warning',
  CANCELLED: 'default',
};

/** Where a warehouse task stands. */
export function TaskStatusTag({ status }: { status: FulfillmentTaskStatus }) {
  const t = useTranslations('admin.fulfillment.taskStatus');
  return <Tag color={COLOR[status]}>{t(status)}</Tag>;
}
