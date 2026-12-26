import { OrderStatus } from '../enums/statuses';
import { AdminCancelReason } from './order-admin';

/** Checkout and orders (docs/11-workflows.md §1–2). */
export const OrderLimits = {
  NOTE_MAX: 500,
  /** How long a proved phone number may be used to place an order. */
  PHONE_TOKEN_MINUTES: 30,
  /** How long the browser that placed an order may open it without an account. */
  ACCESS_COOKIE_DAYS: 30,
  /** Orders one browser can open that way; the oldest gives way. */
  ACCESS_COOKIE_ORDERS_MAX: 10,
  /** Tracking lookups: per IP and minute, and per order number and day. */
  LOOKUPS_PER_IP_PER_MINUTE: 5,
  LOOKUPS_PER_ORDER_PER_DAY: 20,
} as const;

/** Digits of the counter in an order number: ORD-2026-000123. */
const ORDER_NUMBER_DIGITS = 6;

export function formatOrderNumber(prefix: string, year: number, counter: number): string {
  return `${prefix}-${year}-${String(counter).padStart(ORDER_NUMBER_DIGITS, '0')}`;
}

/** As people type it: any case, spaces around. */
export function normalizeOrderNumber(text: string): string {
  return text.trim().toUpperCase();
}

/** Reasons customers can choose when they cancel. */
export const CustomerCancelReason = {
  CHANGED_MIND: 'CHANGED_MIND',
  ORDERED_BY_MISTAKE: 'ORDERED_BY_MISTAKE',
  FOUND_ELSEWHERE: 'FOUND_ELSEWHERE',
  DELIVERY_TOO_SLOW: 'DELIVERY_TOO_SLOW',
  OTHER: 'OTHER',
} as const;
export type CustomerCancelReason = (typeof CustomerCancelReason)[keyof typeof CustomerCancelReason];

/** `orders.cancel_reason_code`: the customer's or staff's reason, or why a job cancelled it. */
export const CancelReason = {
  ...CustomerCancelReason,
  ...AdminCancelReason,
  PAYMENT_WINDOW_EXPIRED: 'PAYMENT_WINDOW_EXPIRED',
  COD_NOT_CONFIRMED: 'COD_NOT_CONFIRMED',
} as const;
export type CancelReason = (typeof CancelReason)[keyof typeof CancelReason];

/** Why cash on delivery is not offered. */
export const CodProblem = {
  DISABLED: 'DISABLED',
  OVER_MAX_VALUE: 'OVER_MAX_VALUE',
  /** The phone is blocked. Only told to somebody who proved the number is theirs. */
  NOT_AVAILABLE: 'NOT_AVAILABLE',
} as const;
export type CodProblem = (typeof CodProblem)[keyof typeof CodProblem];

/** An order's status in customers' words: how the warehouse works is not their business. */
export const CustomerOrderStatus = {
  AWAITING_PAYMENT: 'AWAITING_PAYMENT',
  PLACED: 'PLACED',
  CONFIRMED: 'CONFIRMED',
  PREPARING: 'PREPARING',
  SHIPPED: 'SHIPPED',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  DELIVERY_PROBLEM: 'DELIVERY_PROBLEM',
  RETURNING: 'RETURNING',
  CANCELLED: 'CANCELLED',
} as const;
export type CustomerOrderStatus = (typeof CustomerOrderStatus)[keyof typeof CustomerOrderStatus];

const C = CustomerOrderStatus;
const CUSTOMER_STATUS: Record<OrderStatus, CustomerOrderStatus> = {
  PENDING_PAYMENT: C.AWAITING_PAYMENT,
  PENDING_CONFIRMATION: C.PLACED,
  CONFIRMED: C.CONFIRMED,
  PICKING: C.PREPARING,
  PICKED: C.PREPARING,
  VERIFYING: C.PREPARING,
  VERIFIED: C.PREPARING,
  PACKING: C.PREPARING,
  READY_FOR_COURIER: C.PREPARING,
  ON_HOLD: C.PREPARING,
  HANDED_TO_COURIER: C.SHIPPED,
  IN_TRANSIT: C.SHIPPED,
  OUT_FOR_DELIVERY: C.OUT_FOR_DELIVERY,
  DELIVERED: C.DELIVERED,
  DELIVERY_FAILED: C.DELIVERY_PROBLEM,
  LOST: C.DELIVERY_PROBLEM,
  RETURNING: C.RETURNING,
  RETURNED: C.RETURNING,
  CANCELLED: C.CANCELLED,
};

export function customerOrderStatus(status: OrderStatus): CustomerOrderStatus {
  return CUSTOMER_STATUS[status];
}

/** The usual way of an order, for a progress display. */
export const ORDER_PROGRESS: readonly CustomerOrderStatus[] = [
  C.PLACED,
  C.CONFIRMED,
  C.PREPARING,
  C.SHIPPED,
  C.OUT_FOR_DELIVERY,
  C.DELIVERED,
];

/** Statuses whose items are still on our shelf although they are sold ("committed" stock). */
export const COMMITTED_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.PENDING_PAYMENT,
  OrderStatus.PENDING_CONFIRMATION,
  OrderStatus.CONFIRMED,
  OrderStatus.PICKING,
  OrderStatus.PICKED,
  OrderStatus.VERIFYING,
  OrderStatus.VERIFIED,
  OrderStatus.PACKING,
  OrderStatus.READY_FOR_COURIER,
  OrderStatus.ON_HOLD,
];
