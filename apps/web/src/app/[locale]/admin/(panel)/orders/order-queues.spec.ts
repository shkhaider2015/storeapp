import { OrderStatus } from '@storeapp/shared';
import { ORDER_QUEUES, queueFilter } from './order-queues';

describe('order queues', () => {
  it('starts with the orders that wait for ADMIN and ends with all of them', () => {
    expect(ORDER_QUEUES[0]).toBe('toConfirm');
    expect(queueFilter('all')).toEqual({});
  });

  it('shows the orders that need a review among those to confirm', () => {
    expect(queueFilter('review')).toEqual({
      statuses: [OrderStatus.PENDING_CONFIRMATION],
      flagged: true,
    });
  });
});
