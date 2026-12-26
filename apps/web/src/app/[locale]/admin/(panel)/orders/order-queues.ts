import { OrderStatus } from '@storeapp/shared';

/** The tabs of the order list: the queues ADMIN works through, then everything. */
export const ORDER_QUEUES = [
  'toConfirm',
  'review',
  'onHold',
  'confirmed',
  'awaitingPayment',
  'all',
] as const;
export type OrderQueue = (typeof ORDER_QUEUES)[number];

/** The search body for a tab. */
export function queueFilter(queue: OrderQueue): { statuses?: OrderStatus[]; flagged?: boolean } {
  switch (queue) {
    case 'toConfirm':
      return { statuses: [OrderStatus.PENDING_CONFIRMATION] };
    case 'review':
      return { statuses: [OrderStatus.PENDING_CONFIRMATION], flagged: true };
    case 'onHold':
      return { statuses: [OrderStatus.ON_HOLD] };
    case 'confirmed':
      return { statuses: [OrderStatus.CONFIRMED] };
    case 'awaitingPayment':
      return { statuses: [OrderStatus.PENDING_PAYMENT] };
    case 'all':
      return {};
  }
}
