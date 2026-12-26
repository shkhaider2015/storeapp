import {
  availableTransitions,
  COMMITTED_ORDER_STATUSES,
  customerOrderStatus,
  formatOrderNumber,
  normalizeOrderNumber,
  orderMachine,
  OrderStatus,
  Patterns,
} from '../index';

describe('order numbers', () => {
  it.each([
    [1, 'ORD-2026-000001'],
    [123, 'ORD-2026-000123'],
    [1_234_567, 'ORD-2026-1234567'],
  ])('formats %i', (counter, text) => {
    expect(formatOrderNumber('ORD', 2026, counter)).toBe(text);
    expect(text).toMatch(Patterns.ORDER_NUMBER);
  });

  it('reads them as people type them', () => {
    expect(normalizeOrderNumber(' ord-2026-000123 ')).toBe('ORD-2026-000123');
  });

  it.each(['ORD-26-000123', 'ORD-2026-123', 'ORD2026000123', "ORD-2026-000123'"])(
    'refuses %s',
    (text) => {
      expect(text).not.toMatch(Patterns.ORDER_NUMBER);
    },
  );
});

describe('order statuses', () => {
  it('has customers’ words for every status', () => {
    for (const status of Object.values(OrderStatus))
      expect(customerOrderStatus(status)).toBeTruthy();
  });

  it('counts stock as committed exactly while staff can still cancel the order', () => {
    const cancellable = Object.values(OrderStatus).filter((status) =>
      availableTransitions(orderMachine, status).some((t) => t.event === 'CANCEL'),
    );
    expect([...COMMITTED_ORDER_STATUSES].sort()).toEqual(cancellable.sort());
  });
});
