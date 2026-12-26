import { OrderStatus, PaymentStatus } from '@storeapp/shared';
import { Space } from 'antd';
import preview from '../../../.storybook/preview';
import { OrderStatusTag, PaymentStatusTag } from './order-status-tag';

/** Order and payment status of an order, as staff see them. */
const meta = preview.meta({
  title: 'Admin/OrderStatusTag',
  component: OrderStatusTag,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { status: OrderStatus.PENDING_CONFIRMATION },
});

export const ToConfirm = meta.story();

export const OnHold = meta.story({ args: { status: OrderStatus.ON_HOLD } });

export const EveryStatus = meta.story({
  render: () => (
    <Space wrap>
      {Object.values(OrderStatus).map((status) => (
        <OrderStatusTag key={status} status={status} />
      ))}
    </Space>
  ),
});

export const PaymentStatuses = meta.story({
  render: () => (
    <Space wrap>
      {Object.values(PaymentStatus).map((status) => (
        <PaymentStatusTag key={status} status={status} />
      ))}
    </Space>
  ),
});
