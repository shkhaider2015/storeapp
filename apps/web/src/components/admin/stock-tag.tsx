'use client';

import { type StockLevel } from '@storeapp/shared';
import { Tag } from 'antd';
import { useTranslations } from 'next-intl';

const COLOR: Record<StockLevel, string> = {
  IN_STOCK: 'success',
  LOW: 'warning',
  OUT: 'error',
};

/** In stock, low or sold out. The API decides which. */
export function StockTag({ level }: { level: StockLevel }) {
  const t = useTranslations('admin.stockLevel');
  return <Tag color={COLOR[level]}>{t(level)}</Tag>;
}
