import { FulfillmentTaskStatus } from '@storeapp/shared';
import { Space } from 'antd';
import preview from '../../../.storybook/preview';
import { TaskStatusTag } from './task-status-tag';

/** Where a picking, checking or packing task stands. */
const meta = preview.meta({
  title: 'Admin/TaskStatusTag',
  component: TaskStatusTag,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { status: FulfillmentTaskStatus.WAITING },
});

export const Waiting = meta.story();

export const EveryStatus = meta.story({
  render: () => (
    <Space wrap>
      {Object.values(FulfillmentTaskStatus).map((status) => (
        <TaskStatusTag key={status} status={status} />
      ))}
    </Space>
  ),
});
