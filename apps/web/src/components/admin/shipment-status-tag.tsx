'use client';

import { type ShipmentStatus } from '@storeapp/shared';
import { Tag } from 'antd';
import { useTranslations } from 'next-intl';

const COLOR: Partial<Record<ShipmentStatus, string>> = {
  PENDING_BOOKING: 'processing',
  BOOKED: 'processing',
  BOOKING_FAILED: 'error',
  HANDED_OVER: 'processing',
  PICKED_UP: 'processing',
  PICKUP_FAILED: 'error',
  IN_TRANSIT: 'processing',
  OUT_FOR_DELIVERY: 'processing',
  DELIVERED: 'success',
  DELIVERY_FAILED: 'error',
  REATTEMPT_REQUESTED: 'warning',
  RTO_IN_TRANSIT: 'warning',
  RETURNED_TO_ORIGIN: 'warning',
  LOST: 'error',
};

/** Where a parcel is, or how its booking went. */
export function ShipmentStatusTag({ status }: { status: ShipmentStatus }) {
  const t = useTranslations('admin.shipments.status');
  return <Tag color={COLOR[status]}>{t(status)}</Tag>;
}
