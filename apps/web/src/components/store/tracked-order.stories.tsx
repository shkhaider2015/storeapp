import { CustomerOrderStatus } from '@storeapp/shared';
import preview from '../../../.storybook/preview';
import { storyOrder } from './story-data';
import { TrackedOrder } from './tracked-order';

const { orderNumber, status, placedAt, lines, timeline } = storyOrder;
const tracked = {
  orderNumber,
  status,
  placedAt,
  lines,
  timeline,
  name: 'A***',
  phone: '+92300***4567',
  cityEn: 'Lahore',
  cityUr: 'لاہور',
  codAmountDue: 835_000,
};

const meta = preview.meta({
  title: 'Store/TrackedOrder',
  component: TrackedOrder,
  tags: ['autodocs'],
  args: { order: tracked },
});

export const CashOnDelivery = meta.story();

export const Delivered = meta.story({
  args: {
    order: {
      ...tracked,
      status: CustomerOrderStatus.DELIVERED,
      codAmountDue: null,
      timeline: [
        ...tracked.timeline,
        { status: CustomerOrderStatus.DELIVERED, at: '2026-12-23T08:00:00.000Z' },
      ],
    },
  },
});
