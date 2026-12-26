'use client';

import { type Schema } from '@storeapp/api-client';
import { type CartLineProblem, formatMoney, type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { MediaImage } from '@/components/common/media-image';
import { optionTexts } from '@/features/cart/option-text';
import { localName } from '@/features/catalog/localized';
import styles from './order-lines.module.scss';

export interface OrderLineItem extends Omit<Schema<'OrderProductDto'>, 'nameUr'> {
  nameUr: string | null;
  /** Paisa. Left out where prices are not shown (public tracking). */
  subtotal?: number;
  isReturnable?: boolean;
  problem?: CartLineProblem | null;
}

/** What is ordered, for reading only: at the checkout, on the order and on tracking pages. */
export function OrderLines({ lines, label }: { lines: readonly OrderLineItem[]; label: string }) {
  const t = useTranslations('store.cart');
  const to = useTranslations('store.order');
  const locale = useLocale() as Locale;
  return (
    <ul className={styles.lines} aria-label={label}>
      {lines.map((line, index) => (
        // The list never changes order; tracking lines have no id on purpose.
        <li key={index} className={styles.line}>
          <div className={styles.picture}>
            {line.image?.renditions.length ? (
              <MediaImage image={line.image} alt="" fill sizes="56px" />
            ) : null}
          </div>
          <div className={styles.text}>
            <span className={styles.name}>{localName(line, locale)}</span>
            {line.options.length ? (
              <span className={styles.small}>
                {optionTexts(line.options, locale).map((option, i) => (
                  <span key={option.name}>
                    {i ? ' · ' : null}
                    <bdi>{option.value}</bdi>
                  </span>
                ))}
              </span>
            ) : null}
            <span className={styles.small}>{to('quantity', { count: line.quantity })}</span>
            {line.isReturnable === false ? (
              <span className={styles.small}>{t('finalSale')}</span>
            ) : null}
            {line.problem ? (
              <span className={styles.problem}>{t(`problem.${line.problem}`)}</span>
            ) : null}
          </div>
          {line.subtotal === undefined ? null : (
            <bdi className={styles.amount}>{formatMoney(line.subtotal, locale)}</bdi>
          )}
        </li>
      ))}
    </ul>
  );
}
