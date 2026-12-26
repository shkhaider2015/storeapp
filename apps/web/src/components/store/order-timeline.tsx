'use client';

import { type Schema } from '@storeapp/api-client';
import {
  type CustomerOrderStatus,
  formatDateTime,
  type Locale,
  ORDER_PROGRESS,
} from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import styles from './order-timeline.module.scss';

/** Where the order is: what happened, and what usually comes next. */
export function OrderTimeline({
  timeline,
  status,
}: {
  /** Oldest first. */
  timeline: readonly Schema<'OrderTimelineEntryDto'>[];
  status: CustomerOrderStatus;
}) {
  const t = useTranslations('store.order');
  const locale = useLocale() as Locale;
  const here = ORDER_PROGRESS.indexOf(status);
  const next = here < 0 ? [] : ORDER_PROGRESS.slice(here + 1);
  return (
    <ol className={styles.timeline} aria-label={t('timeline')}>
      {timeline.map((entry, index) => (
        <li
          key={`${entry.status}-${entry.at}`}
          className={styles.done}
          aria-current={index === timeline.length - 1 ? 'step' : undefined}
        >
          <span className={styles.status}>{t(`status.${entry.status}`)}</span>
          <time dateTime={entry.at} className={styles.time}>
            {formatDateTime(entry.at, locale, 'dateTime')}
          </time>
        </li>
      ))}
      {next.map((step) => (
        <li key={step} className={styles.next}>
          <span className={styles.status}>{t(`status.${step}`)}</span>
        </li>
      ))}
    </ol>
  );
}
