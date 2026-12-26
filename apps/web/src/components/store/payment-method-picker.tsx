'use client';

import { formatMoney, type Locale, type PaymentMethod } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { ClayRadio } from '@/components/clay';
import { type PaymentMethodOffer } from '@/features/checkout/checkout-api';
import styles from './store-form.module.scss';

/** How to pay. A method that is not offered stays visible and says why. */
export function PaymentMethodPicker({
  offers,
  value,
  onChange,
}: {
  offers: readonly PaymentMethodOffer[];
  value: PaymentMethod;
  onChange: (method: PaymentMethod) => void;
}) {
  const t = useTranslations('store.checkout.payment');
  const locale = useLocale() as Locale;
  const hint = ({ method, available, problem, fee }: PaymentMethodOffer) => {
    if (problem) return t(`problem.${problem}`);
    if (!available) return t('problem.ONLINE');
    return fee
      ? t.rich('withFee', { amount: () => <bdi>{formatMoney(fee, locale)}</bdi> })
      : t(`hint.${method}`);
  };
  return (
    <div role="radiogroup" aria-labelledby="payment-method" className={styles.form}>
      <h2 id="payment-method" className={styles.subtitle}>
        {t('title')}
      </h2>
      {offers.map((offer) => (
        <ClayRadio
          key={offer.method}
          name="paymentMethod"
          value={offer.method}
          checked={value === offer.method}
          disabled={!offer.available}
          onChange={() => onChange(offer.method)}
          label={t(`method.${offer.method}`)}
          hint={hint(offer)}
        />
      ))}
    </div>
  );
}
