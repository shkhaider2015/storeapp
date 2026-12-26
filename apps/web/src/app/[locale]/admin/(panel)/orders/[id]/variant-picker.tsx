'use client';

import { formatMoney, formatNumber, Limits, type Locale } from '@storeapp/shared';
import { Button, Select, Space } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { localLabel, localName } from '@/features/catalog/localized';
import { useProductQuery, useProductsQuery } from '@/features/catalog/products-api';
import { type EditLineValues } from '@/forms/order-admin';

const SEARCH_DELAY_MS = 300;

/** Finds a published product and one of its active variants, to add to the order. */
export function VariantPicker({
  taken,
  onAdd,
  disabled,
}: {
  /** Variants on the order already. */
  taken: readonly string[];
  onAdd: (line: EditLineValues) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('admin.orders.edit');
  const locale = useLocale() as Locale;
  const [search, setSearch] = useState('');
  const [productId, setProductId] = useState<string>();
  const [variantId, setVariantId] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const products = useProductsQuery({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
    search: search || undefined,
    status: 'PUBLISHED',
  });
  const product = useProductQuery(productId ?? '', { skip: !productId });
  const variants = (product.data?.variants ?? []).filter(
    (variant) => variant.status === 'ACTIVE' && !taken.includes(variant.id),
  );
  const chosen = variants.find((variant) => variant.id === variantId);

  return (
    <Space wrap>
      <Select<string>
        showSearch={{
          filterOption: false,
          onSearch: (text) => {
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setSearch(text.trim()), SEARCH_DELAY_MS);
          },
        }}
        style={{ minInlineSize: '14rem' }}
        disabled={disabled}
        aria-label={t('product')}
        placeholder={t('product')}
        loading={products.isFetching}
        value={productId}
        onChange={(id) => {
          setProductId(id);
          setVariantId(undefined);
        }}
        options={(products.data?.items ?? []).map((p) => ({
          value: p.id,
          label: localName(p, locale),
        }))}
      />
      <Select<string>
        style={{ minInlineSize: '14rem' }}
        disabled={disabled || !productId}
        aria-label={t('variant')}
        placeholder={t('variant')}
        loading={product.isFetching}
        value={variantId}
        onChange={setVariantId}
        options={variants.map((variant) => ({
          value: variant.id,
          label: [
            variant.values.map((value) => localLabel(value, locale)).join(' / ') || variant.sku,
            formatMoney(variant.price, locale),
            t('inStock', { count: formatNumber(variant.stock, locale) }),
          ].join(' · '),
        }))}
      />
      <Button
        disabled={disabled || !chosen || !product.data}
        onClick={() => {
          if (!chosen || !product.data) return;
          onAdd({
            itemId: null,
            variantId: chosen.id,
            sku: chosen.sku,
            nameEn: product.data.nameEn,
            nameUr: product.data.nameUr ?? product.data.nameEn,
            unitPrice: chosen.price,
            quantityBefore: 0,
            quantity: 1,
          });
          setVariantId(undefined);
        }}
      >
        {t('addLine')}
      </Button>
    </Space>
  );
}
