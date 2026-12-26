'use client';

import { formatMoney, type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import styles from './price.module.scss';

/** A price, or "from" the lowest one, with the old price struck through. Amounts in paisa. */
export function Price({
  min,
  max = min,
  compareAt,
  size = 'md',
}: {
  min: number;
  max?: number;
  compareAt?: number | null;
  size?: 'md' | 'lg';
}) {
  const t = useTranslations('store.price');
  const locale = useLocale() as Locale;
  const money = (paisa: number) => <bdi>{formatMoney(paisa, locale)}</bdi>;
  return (
    <span className={`${styles.price} ${styles[size]}`}>
      <span className={styles.current}>
        {max > min ? t.rich('from', { price: () => money(min) }) : money(min)}
      </span>
      {compareAt ? (
        <s className={styles.old}>
          <span className={styles.hidden}>{t('was')} </span>
          {money(compareAt)}
        </s>
      ) : null}
    </span>
  );
}
