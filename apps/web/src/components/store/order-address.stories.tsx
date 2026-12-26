import preview from '../../../.storybook/preview';
import { OrderAddress } from './order-address';
import { storyOrder } from './story-data';

const meta = preview.meta({
  title: 'Store/OrderAddress',
  component: OrderAddress,
  tags: ['autodocs'],
  args: { address: storyOrder.address },
});

export const Default = meta.story();
