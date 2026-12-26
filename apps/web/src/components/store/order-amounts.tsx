'use client';

import { formatMoney, type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import styles from './cart-summary.module.scss';

export interface Amounts {
  subtotal: number;
  discountTotal: number;
  /** Null: not known without a city. */
  shippingFee: number | null;
  codFee: number;
  total: number;
}

/** What an order costs, in paisa. The API worked out every amount. */
export function OrderAmounts({
  amounts,
  couponCode,
}: {
  amounts: Amounts;
  couponCode?: string | null;
}) {
  const t = useTranslations('store.cart.summary');
  const to = useTranslations('store.order.amounts');
  const locale = useLocale() as Locale;
  const money = (paisa: number) => <bdi>{formatMoney(paisa, locale)}</bdi>;
  const { shippingFee } = amounts;
  return (
    <dl className={styles.amounts}>
      <div>
        <dt>{t('subtotal')}</dt>
        <dd>{money(amounts.subtotal)}</dd>
      </div>
      {amounts.discountTotal ? (
        <div>
          <dt>
            {couponCode
              ? to.rich('discountWith', { code: () => <bdi dir="ltr">{couponCode}</bdi> })
              : t('discount')}
          </dt>
          <dd>{money(-amounts.discountTotal)}</dd>
        </div>
      ) : null}
      <div>
        <dt>{t('delivery')}</dt>
        <dd>
          {shippingFee === null ? to('chooseCity') : shippingFee ? money(shippingFee) : t('free')}
        </dd>
      </div>
      {amounts.codFee ? (
        <div>
          <dt>{to('codFee')}</dt>
          <dd>{money(amounts.codFee)}</dd>
        </div>
      ) : null}
      <div className={styles.total}>
        <dt>{t('total')}</dt>
        <dd>{money(amounts.total)}</dd>
      </div>
    </dl>
  );
}
