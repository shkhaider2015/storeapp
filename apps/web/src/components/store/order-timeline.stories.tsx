import { CustomerOrderStatus } from '@storeapp/shared';
import preview from '../../../.storybook/preview';
import { OrderTimeline } from './order-timeline';
import { storyOrder } from './story-data';

const meta = preview.meta({
  title: 'Store/OrderTimeline',
  component: OrderTimeline,
  tags: ['autodocs'],
  args: { timeline: storyOrder.timeline, status: storyOrder.status },
});

export const Preparing = meta.story();

export const Cancelled = meta.story({
  args: {
    status: CustomerOrderStatus.CANCELLED,
    timeline: [
      storyOrder.timeline[0]!,
      { status: CustomerOrderStatus.CANCELLED, at: '2026-12-20T10:00:00.000Z' },
    ],
  },
});
