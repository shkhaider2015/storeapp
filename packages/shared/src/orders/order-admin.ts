import { PaymentMethod } from '../enums/payment-method';
import { OrderStatus } from '../enums/statuses';

/** Order administration by ADMIN (docs/11-workflows.md §4, §6). */

export const OrderAdminLimits = {
  /** Staff send the tracking link again at most this often per order. */
  RESEND_TRACKING_SECONDS: 60,
  REASON_MAX: 300,
  NOTE_MAX: 1000,
  /** Lines of one order, removed ones included. */
  LINES_MAX: 50,
  /** Staff may sell more of one variant than a shopper can put in a cart. */
  LINE_QUANTITY_MAX: 99,
  /** Shortest text the order list searches for. */
  SEARCH_MIN: 3,
} as const;

/** Why staff cancel an order (`orders.cancel_reason_code`, with `CancelReason`). */
export const AdminCancelReason = {
  CUSTOMER_REQUEST: 'CUSTOMER_REQUEST',
  CUSTOMER_UNREACHABLE: 'CUSTOMER_UNREACHABLE',
  SUSPECTED_FRAUD: 'SUSPECTED_FRAUD',
  OUT_OF_STOCK: 'OUT_OF_STOCK',
  DUPLICATE_ORDER: 'DUPLICATE_ORDER',
  NOT_DELIVERABLE: 'NOT_DELIVERABLE',
  OTHER: 'OTHER',
} as const;
export type AdminCancelReason = (typeof AdminCancelReason)[keyof typeof AdminCancelReason];

/** `order_notes.kind`: what staff wrote down, and the confirmation calls. */
export const OrderNoteKind = {
  NOTE: 'NOTE',
  CALL_REACHED: 'CALL_REACHED',
  /** The phone was proved by a code, but nobody answered: counts as a risk signal. */
  CALL_UNREACHABLE: 'CALL_UNREACHABLE',
} as const;
export type OrderNoteKind = (typeof OrderNoteKind)[keyof typeof OrderNoteKind];

/** Entries of the staff timeline of an order. */
export const OrderTimelineKind = {
  STATUS: 'STATUS',
  PAYMENT_STATUS: 'PAYMENT_STATUS',
  EDIT: 'EDIT',
  NOTE: 'NOTE',
} as const;
export type OrderTimelineKind = (typeof OrderTimelineKind)[keyof typeof OrderTimelineKind];

/** What an edit changes, one column of the table in docs/11-workflows.md §6. */
export const OrderEditPart = {
  /** Name, phone and email of the contact and the recipient. */
  CONTACT: 'CONTACT',
  ADDRESS: 'ADDRESS',
  ITEMS: 'ITEMS',
  /** Shipping fee and discounts. */
  CHARGES: 'CHARGES',
} as const;
export type OrderEditPart = (typeof OrderEditPart)[keyof typeof OrderEditPart];

export const EditAccess = {
  ALLOWED: 'ALLOWED',
  /** Not by editing: a delivery re-attempt sends the corrected address or phone to the courier. */
  REATTEMPT_ONLY: 'REATTEMPT_ONLY',
  NOT_ALLOWED: 'NOT_ALLOWED',
} as const;
export type EditAccess = (typeof EditAccess)[keyof typeof EditAccess];

/** What an edit does to the courier booking. */
export const CourierAction = {
  NONE: 'NONE',
  /** Changed at the courier if it can, else cancelled and booked again. */
  UPDATE: 'UPDATE',
  /** Cancelled and booked again. */
  REBOOK: 'REBOOK',
  /** Cancelled: the order goes back to be picked, and is booked when it is packed again. */
  CANCEL: 'CANCEL',
} as const;
export type CourierAction = (typeof CourierAction)[keyof typeof CourierAction];

export interface OrderEditRule {
  access: EditAccess;
  /** The order goes back to CONFIRMED: open tasks end and the items are picked again. */
  restart: boolean;
  courier: CourierAction;
}

type EditRow = Readonly<Record<OrderEditPart, OrderEditRule>>;

const rule = (
  access: EditAccess,
  courier: CourierAction = CourierAction.NONE,
  restart = false,
): OrderEditRule => ({ access, restart, courier });

const FREE = rule(EditAccess.ALLOWED);
const NO = rule(EditAccess.NOT_ALLOWED);
const REATTEMPT = rule(EditAccess.REATTEMPT_ONLY);

const row = (
  contact: OrderEditRule,
  address: OrderEditRule,
  items: OrderEditRule,
  charges: OrderEditRule,
): EditRow => ({ CONTACT: contact, ADDRESS: address, ITEMS: items, CHARGES: charges });

const CLOSED = row(NO, NO, NO, NO);
const BEFORE_PICKING = row(FREE, FREE, FREE, FREE);
const PICKING_STARTED = row(FREE, FREE, rule(EditAccess.ALLOWED, CourierAction.NONE, true), FREE);
const BOOKED = row(
  rule(EditAccess.ALLOWED, CourierAction.UPDATE),
  rule(EditAccess.ALLOWED, CourierAction.REBOOK),
  rule(EditAccess.ALLOWED, CourierAction.CANCEL, true),
  // Only when the amount to collect changes.
  rule(EditAccess.ALLOWED, CourierAction.UPDATE),
);
const WITH_COURIER = row(REATTEMPT, REATTEMPT, NO, NO);

const S = OrderStatus;

/** docs/11-workflows.md §6, one row per status. */
export const ORDER_EDIT_RULES: Readonly<Record<OrderStatus, EditRow>> = {
  [S.PENDING_PAYMENT]: CLOSED,
  [S.PENDING_CONFIRMATION]: BEFORE_PICKING,
  [S.CONFIRMED]: BEFORE_PICKING,
  [S.ON_HOLD]: BEFORE_PICKING,
  [S.PICKING]: PICKING_STARTED,
  [S.PICKED]: PICKING_STARTED,
  [S.VERIFYING]: PICKING_STARTED,
  [S.VERIFIED]: PICKING_STARTED,
  [S.PACKING]: BOOKED,
  [S.READY_FOR_COURIER]: BOOKED,
  [S.HANDED_TO_COURIER]: WITH_COURIER,
  [S.IN_TRANSIT]: WITH_COURIER,
  [S.OUT_FOR_DELIVERY]: WITH_COURIER,
  [S.DELIVERY_FAILED]: WITH_COURIER,
  [S.DELIVERED]: CLOSED,
  [S.RETURNING]: CLOSED,
  [S.RETURNED]: CLOSED,
  [S.LOST]: CLOSED,
  [S.CANCELLED]: CLOSED,
};

export function orderEditRule(status: OrderStatus, part: OrderEditPart): OrderEditRule {
  return ORDER_EDIT_RULES[status][part];
}

/** Parts staff can change in this status by editing the order. */
export function editableParts(status: OrderStatus): OrderEditPart[] {
  return Object.values(OrderEditPart).filter(
    (part) => orderEditRule(status, part).access === EditAccess.ALLOWED,
  );
}

/** `order_edits.balance_action`: what a new total means for the money. */
export const OrderBalanceAction = {
  NONE: 'NONE',
  /** Paid online, and the order now costs less. */
  REFUND_DUE: 'REFUND_DUE',
  /** Paid online, and the order now costs more: the courier collects the rest. */
  COLLECT_DIFFERENCE: 'COLLECT_DIFFERENCE',
  /** Cash on delivery: the courier collects the new total. */
  COD_AMOUNT_UPDATED: 'COD_AMOUNT_UPDATED',
} as const;
export type OrderBalanceAction = (typeof OrderBalanceAction)[keyof typeof OrderBalanceAction];

/** For a paid online order whose total goes up. A payment link comes with the gateway (L1). */
export const BalanceChoice = { COLLECT_DIFFERENCE: 'COLLECT_DIFFERENCE' } as const;
export type BalanceChoice = (typeof BalanceChoice)[keyof typeof BalanceChoice];

/** An edit that leaves the coupon's minimum behind needs one of these. */
export const CouponDecision = { KEEP: 'KEEP', REMOVE: 'REMOVE' } as const;
export type CouponDecision = (typeof CouponDecision)[keyof typeof CouponDecision];

interface OrderMoney {
  paymentMethod: PaymentMethod;
  total: number;
  paidTotal: number;
  refundedTotal: number;
  /** A cancelled order owes back everything paid. */
  status?: OrderStatus;
}

/** What the courier collects at the door: all of a COD order, the rest of a paid one. */
export function amountToCollect({ total, paidTotal, refundedTotal, status }: OrderMoney): number {
  if (status === OrderStatus.CANCELLED) return 0;
  return Math.max(0, total - (paidTotal - refundedTotal));
}

/** Paid, and not refunded yet, beyond what the order costs now (all of it once cancelled). */
export function refundDue({ total, paidTotal, refundedTotal, status }: OrderMoney): number {
  const costs = status === OrderStatus.CANCELLED ? 0 : total;
  return Math.max(0, paidTotal - refundedTotal - costs);
}

/** What an edit to `newTotal` means for the money (docs/11-workflows.md §6). */
export function editBalance(
  order: OrderMoney,
  newTotal: number,
): { action: OrderBalanceAction; amount: number } {
  if (newTotal === order.total) return { action: OrderBalanceAction.NONE, amount: 0 };
  if (order.paymentMethod === PaymentMethod.COD) {
    return { action: OrderBalanceAction.COD_AMOUNT_UPDATED, amount: newTotal };
  }
  const changed = { ...order, total: newTotal, status: undefined };
  const refund = refundDue(changed);
  if (refund) return { action: OrderBalanceAction.REFUND_DUE, amount: refund };
  const collect = amountToCollect(changed);
  if (collect) return { action: OrderBalanceAction.COLLECT_DIFFERENCE, amount: collect };
  return { action: OrderBalanceAction.NONE, amount: 0 };
}
