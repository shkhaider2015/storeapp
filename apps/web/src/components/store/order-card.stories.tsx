import preview from '../../../.storybook/preview';
import { OrderCard } from './order-card';
import { storyOrder } from './story-data';

const meta = preview.meta({
  title: 'Store/OrderCard',
  component: OrderCard,
  tags: ['autodocs'],
  args: { order: { ...storyOrder, itemCount: 4, firstItem: storyOrder.lines[0]! } },
});

export const Default = meta.story();

export const OneItem = meta.story({
  args: { order: { ...storyOrder, itemCount: 2, firstItem: storyOrder.lines[0]! } },
});
