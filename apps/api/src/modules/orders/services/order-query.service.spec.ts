import { CustomerOrderStatus, OrderStatus } from '@storeapp/shared';
import { toTimeline } from './order-query.service';

describe('toTimeline', () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 26, 10, minute));

  it('tells the steps customers know, once each', () => {
    const history = [
      OrderStatus.PENDING_CONFIRMATION,
      OrderStatus.CONFIRMED,
      OrderStatus.PICKING,
      OrderStatus.PICKED,
      OrderStatus.VERIFYING,
      OrderStatus.PICKING,
    ].map((toStatus, i) => ({ toStatus, createdAt: at(i) }));
    expect(toTimeline(history)).toEqual([
      { status: CustomerOrderStatus.PLACED, at: at(0) },
      { status: CustomerOrderStatus.CONFIRMED, at: at(1) },
      { status: CustomerOrderStatus.PREPARING, at: at(2) },
    ]);
  });

  it('shows a step again when the order went back to it', () => {
    const history = [
      OrderStatus.PENDING_PAYMENT,
      OrderStatus.CANCELLED,
      OrderStatus.PENDING_CONFIRMATION,
    ].map((toStatus, i) => ({ toStatus, createdAt: at(i) }));
    expect(toTimeline(history).map((entry) => entry.status)).toEqual([
      CustomerOrderStatus.AWAITING_PAYMENT,
      CustomerOrderStatus.CANCELLED,
      CustomerOrderStatus.PLACED,
    ]);
  });
});
