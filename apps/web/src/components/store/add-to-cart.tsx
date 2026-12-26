'use client';

import { ShoppingCartOutlined } from '@ant-design/icons';
import { CartLimits, ErrorCode } from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ClayButton, ClayStepper } from '@/components/clay';
import { useAddToCartMutation } from '@/features/cart/cart-api';
import { CART_PATH } from '@/features/storefront/store-paths';
import { type StoreVariant } from '@/features/storefront/types';
import { Link } from '@/i18n/navigation';
import styles from './add-to-cart.module.scss';
import { ErrorNotice } from './error-notice';
import { Notice } from './notice';
import formStyles from './store-form.module.scss';

/** Quantity and button for one variant. Mount it anew when another variant is chosen. */
export function AddToCart({ variant }: { variant: Pick<StoreVariant, 'id' | 'inStock'> }) {
  const t = useTranslations('store.cart');
  const [quantity, setQuantity] = useState(1);
  const [add, { isLoading, isSuccess, error }] = useAddToCartMutation();
  if (!variant.inStock) return null;
  return (
    <div className={styles.box}>
      <div className={styles.row}>
        <ClayStepper
          value={quantity}
          max={CartLimits.LINE_QUANTITY_MAX}
          onChange={setQuantity}
          label={t('quantity')}
          decreaseLabel={t('decrease')}
          increaseLabel={t('increase')}
        />
        <ClayButton
          variant="accent"
          className={styles.button}
          icon={<ShoppingCartOutlined />}
          aria-disabled={isLoading || undefined}
          onClick={() => {
            if (!isLoading) void add({ variantId: variant.id, quantity });
          }}
        >
          {t('add')}
        </ClayButton>
      </div>
      {isSuccess ? (
        <Notice tone="success">
          <span>
            {t('added')}{' '}
            <Link href={CART_PATH} className={formStyles.link}>
              {t('view')}
            </Link>
          </span>
        </Notice>
      ) : null}
      <ErrorNotice
        error={error}
        texts={{
          [ErrorCode.NOT_FOUND]: t('problem.UNAVAILABLE'),
          [ErrorCode.INSUFFICIENT_STOCK]: t('notThatMany'),
        }}
      />
    </div>
  );
}
