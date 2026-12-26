'use client';

import { type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { localName, localText } from '@/features/catalog/localized';
import { VARIANT_PARAM } from '@/features/storefront/store-paths';
import { type StoreProduct, type StoreVariant } from '@/features/storefront/types';
import { initialVariant } from '@/features/storefront/variant-selection';
import { AddToCart } from './add-to-cart';
import { Price } from './price';
import { ProductGallery } from './product-gallery';
import styles from './product-view.module.scss';
import { VariantPicker } from './variant-picker';

type Product = Pick<
  StoreProduct,
  | 'nameEn'
  | 'nameUr'
  | 'shortDescriptionEn'
  | 'shortDescriptionUr'
  | 'images'
  | 'axes'
  | 'variants'
  | 'isReturnable'
>;

/** Pictures, name, price and choices of a product; they follow the chosen variant. */
export function ProductView({
  product,
  initialSku,
}: {
  product: Product;
  initialSku?: string | null;
}) {
  const t = useTranslations('store.product');
  const locale = useLocale() as Locale;
  const [variant, setVariant] = useState(() => initialVariant(product, initialSku));
  const [imageId, setImageId] = useState(() => variant.imageIds[0] ?? null);
  const name = localName(product, locale);
  const summary = localText(product.shortDescriptionEn, product.shortDescriptionUr, locale);

  const select = (next: StoreVariant) => {
    setVariant(next);
    if (next.imageIds.length) setImageId(next.imageIds[0]!);
    // So that a copied link, a reload or the language switch keeps the choice.
    const url = new URL(window.location.href);
    url.searchParams.set(VARIANT_PARAM, next.sku);
    window.history.replaceState(null, '', url);
  };

  return (
    <div className={styles.layout}>
      <ProductGallery
        images={product.images}
        productName={name}
        selectedId={imageId}
        onSelect={setImageId}
      />
      <div className={styles.details}>
        <h1 className={styles.name}>{name}</h1>
        <div role="status" className={styles.offer}>
          <Price min={variant.price} compareAt={variant.compareAtPrice} size="lg" />
          <span className={variant.inStock ? styles.inStock : styles.soldOut}>
            {t(variant.inStock ? 'inStock' : 'soldOut')}
          </span>
        </div>
        {summary ? <p className={styles.summary}>{summary}</p> : null}
        {product.axes.length ? (
          <VariantPicker
            axes={product.axes}
            variants={product.variants}
            selected={variant}
            onSelect={select}
          />
        ) : null}
        <AddToCart key={variant.id} variant={variant} />
        <p className={styles.note}>
          {t.rich('sku', { sku: () => <bdi dir="ltr">{variant.sku}</bdi> })}
          <br />
          {t(product.isReturnable ? 'returnable' : 'notReturnable')}
        </p>
      </div>
    </div>
  );
}
