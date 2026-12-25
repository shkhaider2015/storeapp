'use client';

import { formatMoney, type Locale, type ProductStatus } from '@storeapp/shared';
import { Space, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';

const STATUS_COLOR: Record<ProductStatus, string | undefined> = {
  DRAFT: undefined,
  PUBLISHED: 'success',
  ARCHIVED: 'default',
};

export function ProductTags({
  product,
}: {
  product: { status: ProductStatus; urduComplete: boolean; isFeatured: boolean };
}) {
  const t = useTranslations('admin.products');
  return (
    <Space size={[4, 4]} wrap>
      <Tag color={STATUS_COLOR[product.status]}>{t(`status.${product.status}`)}</Tag>
      {!product.urduComplete ? <Tag color="warning">{t('tags.missingUrdu')}</Tag> : null}
      {product.isFeatured ? <Tag color="processing">{t('tags.featured')}</Tag> : null}
    </Space>
  );
}

/** `Rs 1,250`, or from the lowest to the highest price. */
export function PriceRange({ min, max }: { min: number | null; max: number | null }) {
  const locale = useLocale() as Locale;
  if (min === null || max === null) return null;
  return (
    <span>
      <bdi>{formatMoney(min, locale)}</bdi>
      {max !== min ? (
        <>
          {' – '}
          <bdi>{formatMoney(max, locale)}</bdi>
        </>
      ) : null}
    </span>
  );
}
