import { PaymentMethod } from '../enums/payment-method';
import { OrderStatus } from '../enums/statuses';
import { availableTransitions, orderMachine } from '../state-machines';
import {
  amountToCollect,
  CourierAction,
  EditAccess,
  editableParts,
  editBalance,
  ORDER_EDIT_RULES,
  OrderBalanceAction,
  OrderEditPart,
  orderEditRule,
  refundDue,
} from './order-admin';

const S = OrderStatus;
const { CONTACT, ADDRESS, ITEMS, CHARGES } = OrderEditPart;
const { ALLOWED, REATTEMPT_ONLY, NOT_ALLOWED } = EditAccess;

describe('order edit rules (docs/11-workflows.md §6)', () => {
  it('has a row for every status', () => {
    expect(Object.keys(ORDER_EDIT_RULES).sort()).toEqual(Object.values(OrderStatus).sort());
  });

  it('lets nothing change while the payment is open', () => {
    expect(editableParts(S.PENDING_PAYMENT)).toEqual([]);
  });

  it.each([S.PENDING_CONFIRMATION, S.CONFIRMED, S.ON_HOLD])(
    'lets everything change in place in %s',
    (status) => {
      for (const part of [CONTACT, ADDRESS, ITEMS, CHARGES]) {
        expect(orderEditRule(status, part)).toEqual({
          access: ALLOWED,
          restart: false,
          courier: CourierAction.NONE,
        });
      }
    },
  );

  it.each([S.PICKING, S.PICKED, S.VERIFYING, S.VERIFIED])(
    'sends the order back to be picked when its items change in %s',
    (status) => {
      expect(orderEditRule(status, ITEMS)).toMatchObject({ access: ALLOWED, restart: true });
      for (const part of [CONTACT, ADDRESS, CHARGES]) {
        expect(orderEditRule(status, part)).toMatchObject({ access: ALLOWED, restart: false });
      }
    },
  );

  it.each([S.PACKING, S.READY_FOR_COURIER])('involves the courier booking in %s', (status) => {
    expect(orderEditRule(status, CONTACT).courier).toBe(CourierAction.UPDATE);
    expect(orderEditRule(status, ADDRESS).courier).toBe(CourierAction.REBOOK);
    expect(orderEditRule(status, ITEMS)).toEqual({
      access: ALLOWED,
      restart: true,
      courier: CourierAction.CANCEL,
    });
    expect(orderEditRule(status, CHARGES).courier).toBe(CourierAction.UPDATE);
  });

  it.each([S.HANDED_TO_COURIER, S.IN_TRANSIT, S.OUT_FOR_DELIVERY, S.DELIVERY_FAILED])(
    'only corrects the address or phone through a re-attempt in %s',
    (status) => {
      expect(orderEditRule(status, CONTACT).access).toBe(REATTEMPT_ONLY);
      expect(orderEditRule(status, ADDRESS).access).toBe(REATTEMPT_ONLY);
      expect(orderEditRule(status, ITEMS).access).toBe(NOT_ALLOWED);
      expect(orderEditRule(status, CHARGES).access).toBe(NOT_ALLOWED);
    },
  );

  it.each([S.DELIVERED, S.RETURNING, S.RETURNED, S.LOST, S.CANCELLED])(
    'closes %s to edits',
    (status) => {
      expect(editableParts(status)).toEqual([]);
    },
  );

  it('restarts only from statuses the order machine can take back to CONFIRMED', () => {
    for (const status of Object.values(OrderStatus)) {
      if (!orderEditRule(status, ITEMS).restart) continue;
      expect(availableTransitions(orderMachine, status).map((t) => t.event)).toContain(
        'EDIT_RESTART',
      );
    }
  });
});

describe('editBalance', () => {
  const cod = { paymentMethod: PaymentMethod.COD, total: 5000, paidTotal: 0, refundedTotal: 0 };
  const paid = {
    paymentMethod: PaymentMethod.ONLINE,
    total: 5000,
    paidTotal: 5000,
    refundedTotal: 0,
  };

  it.each([
    ['COD, same total', cod, 5000, OrderBalanceAction.NONE, 0],
    ['COD, more', cod, 6500, OrderBalanceAction.COD_AMOUNT_UPDATED, 6500],
    ['COD, less', cod, 1200, OrderBalanceAction.COD_AMOUNT_UPDATED, 1200],
    ['paid, same total', paid, 5000, OrderBalanceAction.NONE, 0],
    ['paid, less', paid, 3800, OrderBalanceAction.REFUND_DUE, 1200],
    ['paid, more', paid, 5300, OrderBalanceAction.COLLECT_DIFFERENCE, 300],
    [
      'paid, more than before, partly refunded',
      { ...paid, refundedTotal: 1000, total: 4000 },
      4500,
      OrderBalanceAction.COLLECT_DIFFERENCE,
      500,
    ],
    [
      'paid with a balance, back to what was paid',
      { ...paid, total: 5300 },
      5000,
      OrderBalanceAction.NONE,
      0,
    ],
    [
      'paid with a balance, now below what was paid',
      { ...paid, total: 5300 },
      4900,
      OrderBalanceAction.REFUND_DUE,
      100,
    ],
  ] as const)('%s', (_, order, newTotal, action, amount) => {
    expect(editBalance(order, newTotal)).toEqual({ action, amount });
  });

  it('collects the whole COD total and the rest of a paid order', () => {
    expect(amountToCollect(cod)).toBe(5000);
    expect(amountToCollect(paid)).toBe(0);
    expect(amountToCollect({ ...paid, total: 5300 })).toBe(300);
    expect(refundDue({ ...paid, total: 4000 })).toBe(1000);
    expect(refundDue({ ...paid, total: 4000, refundedTotal: 1000 })).toBe(0);
    expect(refundDue({ ...paid, status: OrderStatus.CANCELLED })).toBe(5000);
    expect(amountToCollect({ ...cod, status: OrderStatus.CANCELLED })).toBe(0);
    expect(refundDue({ ...paid, status: OrderStatus.CANCELLED, refundedTotal: 2000 })).toBe(3000);
  });
});
