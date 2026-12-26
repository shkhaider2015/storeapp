'use client';

import { CouponType, formatMoney, type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode } from 'react';
import { ClayButton, ClayButtonLink, ClayCard } from '@/components/clay';
import { type Cart } from '@/features/cart/cart-api';
import { CHECKOUT_PATH } from '@/features/storefront/store-paths';
import styles from './cart-summary.module.scss';
import formStyles from './store-form.module.scss';

/** What the cart costs. The API worked out every amount; delivery depends on the city. */
export function CartSummary({
  cart,
  children,
}: {
  cart: Pick<
    Cart,
    'subtotal' | 'discountTotal' | 'total' | 'freeShippingRemaining' | 'canCheckout' | 'coupon'
  >;
  /** The coupon form. */
  children?: ReactNode;
}) {
  const t = useTranslations('store.cart.summary');
  const locale = useLocale() as Locale;
  const money = (paisa: number) => <bdi>{formatMoney(paisa, locale)}</bdi>;
  const { coupon, freeShippingRemaining } = cart;
  const freeDelivery =
    freeShippingRemaining === 0 || (coupon?.type === CouponType.FREE_SHIPPING && !coupon.problem);
  return (
    <ClayCard as="section" className={styles.summary} aria-labelledby="cart-summary">
      <h2 id="cart-summary" className={formStyles.subtitle}>
        {t('title')}
      </h2>
      {children}
      <dl className={styles.amounts}>
        <div>
          <dt>{t('subtotal')}</dt>
          <dd>{money(cart.subtotal)}</dd>
        </div>
        {cart.discountTotal ? (
          <div>
            <dt>{t('discount')}</dt>
            <dd>{money(-cart.discountTotal)}</dd>
          </div>
        ) : null}
        <div>
          <dt>{t('delivery')}</dt>
          <dd>{t(freeDelivery ? 'free' : 'atCheckout')}</dd>
        </div>
        <div className={styles.total}>
          <dt>{t('total')}</dt>
          <dd>{money(cart.total)}</dd>
        </div>
      </dl>
      {freeShippingRemaining && !freeDelivery ? (
        <p className={formStyles.lead}>
          {t.rich('untilFree', { amount: () => money(freeShippingRemaining) })}
        </p>
      ) : null}
      {cart.canCheckout ? (
        <ClayButtonLink href={CHECKOUT_PATH} variant="accent" block>
          {t('checkout')}
        </ClayButtonLink>
      ) : (
        <>
          <ClayButton variant="accent" block disabled aria-describedby="checkout-note">
            {t('checkout')}
          </ClayButton>
          <p id="checkout-note" className={formStyles.lead}>
            {t('solveFirst')}
          </p>
        </>
      )}
    </ClayCard>
  );
}
