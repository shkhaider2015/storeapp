'use client';

import { ErrorCode } from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import { ClayButton, ClayButtonLink, ClayCard } from '@/components/clay';
import { CartLine } from '@/components/store/cart-line';
import { CartMergeNotices } from '@/components/store/cart-merge-notices';
import { CartSummary } from '@/components/store/cart-summary';
import { CouponForm } from '@/components/store/coupon-form';
import { ErrorNotice } from '@/components/store/error-notice';
import formStyles from '@/components/store/store-form.module.scss';
import {
  cartApi,
  useApplyCouponMutation,
  useCartQuery,
  useChangeQuantityMutation,
  useRemoveCouponMutation,
  useRemoveFromCartMutation,
} from '@/features/cart/cart-api';
import { useAppDispatch } from '@/store/hooks';
import styles from './cart-screen.module.scss';

/** The cart: items, coupon and amounts, always as the API last answered. */
export function CartScreen() {
  const t = useTranslations('store.cart');
  const dispatch = useAppDispatch();
  // Prices and stock may have changed since the header asked.
  const {
    data: cart,
    error,
    refetch,
  } = useCartQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [changeQuantity, change] = useChangeQuantityMutation();
  const [remove, removal] = useRemoveFromCartMutation();
  const [applyCoupon, applying] = useApplyCouponMutation();
  const [removeCoupon, couponRemoval] = useRemoveCouponMutation();

  const dismissNotices = () =>
    dispatch(
      cartApi.util.updateQueryData('cart', undefined, (draft) => {
        draft.mergeNotices = [];
      }),
    );

  if (!cart) {
    return (
      <div className={styles.page}>
        <h1 className={formStyles.title}>{t('title')}</h1>
        {error ? (
          <>
            <ErrorNotice error={error} />
            <div>
              <ClayButton onClick={() => void refetch()}>{t('retry')}</ClayButton>
            </div>
          </>
        ) : (
          <p role="status">{t('loading')}</p>
        )}
      </div>
    );
  }
  return (
    <div className={styles.page}>
      <h1 className={formStyles.title}>{t('title')}</h1>
      <CartMergeNotices notices={cart.mergeNotices} onDismiss={dismissNotices} />
      <ErrorNotice
        error={change.error ?? removal.error ?? couponRemoval.error}
        texts={{
          [ErrorCode.INSUFFICIENT_STOCK]: t('notThatMany'),
          [ErrorCode.NOT_FOUND]: t('problem.UNAVAILABLE'),
        }}
      />
      {cart.lines.length ? (
        <div className={styles.layout}>
          <ClayCard>
            <ul className={styles.lines} aria-label={t('items')}>
              {cart.lines.map((line) => (
                <CartLine
                  key={line.variantId}
                  line={line}
                  onQuantity={(quantity) =>
                    changeQuantity({ variantId: line.variantId, quantity }).unwrap()
                  }
                  onRemove={() => void remove(line.variantId)}
                  removing={removal.isLoading && removal.originalArgs === line.variantId}
                />
              ))}
            </ul>
          </ClayCard>
          <CartSummary cart={cart}>
            <CouponForm
              coupon={cart.coupon}
              error={applying.error}
              onApply={applyCoupon}
              onRemove={() => {
                applying.reset();
                void removeCoupon();
              }}
              busy={applying.isLoading || couponRemoval.isLoading}
            />
          </CartSummary>
        </div>
      ) : (
        <ClayCard className={styles.empty}>
          <p className={formStyles.lead}>{t('empty')}</p>
          <ClayButtonLink href="/">{t('browse')}</ClayButtonLink>
        </ClayCard>
      )}
    </div>
  );
}
