'use client';

import { Serviceability } from '@storeapp/shared';
import { Tag } from 'antd';
import { useTranslations } from 'next-intl';

const COLOR: Record<Serviceability, string> = {
  SERVED: 'success',
  BLOCKED: 'error',
  NOT_SERVED: 'default',
  COD_NOT_AVAILABLE: 'warning',
  UNAVAILABLE: 'default',
};

/** Whether a courier can take an order to a city. The API decides; this only shows it. */
export function ServiceabilityTag({ value }: { value: Serviceability }) {
  const t = useTranslations('admin.couriers.serviceability');
  return <Tag color={COLOR[value]}>{t(value)}</Tag>;
}

export const isServed = (value: Serviceability) => value === Serviceability.SERVED;
