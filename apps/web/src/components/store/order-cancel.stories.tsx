import preview from '../../../.storybook/preview';
import { OrderCancel } from './order-cancel';

const meta = preview.meta({
  title: 'Store/OrderCancel',
  component: OrderCancel,
  tags: ['autodocs'],
  args: { paid: false, onCancel: () => Promise.resolve() },
});

export const Default = meta.story();

export const Paid = meta.story({ args: { paid: true } });
