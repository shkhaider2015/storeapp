'use client';

import { type OrderStatus, type PaymentStatus } from '@storeapp/shared';
import { Tag } from 'antd';
import { useTranslations } from 'next-intl';

const STATUS_COLOR: Partial<Record<OrderStatus, string>> = {
  PENDING_PAYMENT: 'default',
  PENDING_CONFIRMATION: 'warning',
  CONFIRMED: 'processing',
  PICKING: 'processing',
  PICKED: 'processing',
  VERIFYING: 'processing',
  VERIFIED: 'processing',
  PACKING: 'processing',
  READY_FOR_COURIER: 'processing',
  HANDED_TO_COURIER: 'processing',
  IN_TRANSIT: 'processing',
  OUT_FOR_DELIVERY: 'processing',
  DELIVERED: 'success',
  DELIVERY_FAILED: 'error',
  RETURNING: 'warning',
  RETURNED: 'warning',
  ON_HOLD: 'warning',
  CANCELLED: 'default',
  LOST: 'error',
};

const PAYMENT_COLOR: Partial<Record<PaymentStatus, string>> = {
  PAID: 'success',
  SETTLED: 'success',
  COLLECTED_BY_COURIER: 'processing',
  COD_PENDING: 'warning',
  FAILED: 'error',
  EXPIRED: 'default',
  VOIDED: 'default',
  PARTIALLY_REFUNDED: 'default',
  REFUNDED: 'default',
};

/** The warehouse status of an order, in staff words. */
export function OrderStatusTag({ status }: { status: OrderStatus }) {
  const t = useTranslations('admin.orders.status');
  return <Tag color={STATUS_COLOR[status]}>{t(status)}</Tag>;
}

/** Where the money of an order stands. */
export function PaymentStatusTag({ status }: { status: PaymentStatus }) {
  const t = useTranslations('admin.orders.paymentStatus');
  return <Tag color={PAYMENT_COLOR[status]}>{t(status)}</Tag>;
}
