'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode } from 'react';
import { ClayCard } from '@/components/clay';
import { type CheckoutQuote } from '@/features/checkout/checkout-api';
import styles from './cart-summary.module.scss';
import { OrderAmounts } from './order-amounts';
import { OrderLines } from './order-lines';
import formStyles from './store-form.module.scss';

/** What is about to be ordered and what it costs, as the API last worked it out. */
export function CheckoutSummary({
  quote,
  updating = false,
  coupon,
  children,
}: {
  quote: Pick<
    CheckoutQuote,
    'lines' | 'coupon' | 'subtotal' | 'discountTotal' | 'shippingFee' | 'codFee' | 'total'
  >;
  /** The amounts are being worked out again. */
  updating?: boolean;
  coupon?: ReactNode;
  /** The order button and what goes with it. */
  children?: ReactNode;
}) {
  const t = useTranslations('store.cart');
  return (
    <ClayCard as="section" className={styles.summary} aria-labelledby="checkout-summary">
      <h2 id="checkout-summary" className={formStyles.subtitle}>
        {t('summary.title')}
      </h2>
      <OrderLines lines={quote.lines} label={t('items')} />
      {coupon}
      <div aria-busy={updating}>
        <OrderAmounts amounts={quote} />
      </div>
      {children}
    </ClayCard>
  );
}
