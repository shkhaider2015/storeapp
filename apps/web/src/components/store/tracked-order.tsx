'use client';

import { formatDateTime, formatMoney, type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { ClayCard } from '@/components/clay';
import { localText } from '@/features/catalog/localized';
import { type TrackedOrder as Tracked } from '@/features/orders/orders-api';
import { Notice } from './notice';
import { OrderLines } from './order-lines';
import styles from './order-screen.module.scss';
import { OrderTimeline } from './order-timeline';
import formStyles from './store-form.module.scss';

/** The public tracking page: where the order is, with what identifies people masked. */
export function TrackedOrder({ order }: { order: Tracked }) {
  const t = useTranslations('store.track');
  const to = useTranslations('store.order');
  const locale = useLocale() as Locale;
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={formStyles.title}>
          {to.rich('title', { number: () => <bdi dir="ltr">{order.orderNumber}</bdi> })}
        </h1>
        <p className={formStyles.lead}>
          {to('placedAt', { time: formatDateTime(order.placedAt, locale, 'dateTime') })}
        </p>
      </header>
      {order.codAmountDue ? (
        <Notice>
          <span>
            {t.rich('codDue', {
              amount: () => (
                <strong>
                  <bdi>{formatMoney(order.codAmountDue!, locale)}</bdi>
                </strong>
              ),
            })}
          </span>
        </Notice>
      ) : null}
      <div className={styles.layout}>
        <ClayCard as="section" className={formStyles.card}>
          <h2 className={formStyles.subtitle}>{to('timeline')}</h2>
          <OrderTimeline timeline={order.timeline} status={order.status} />
        </ClayCard>
        <div className={styles.column}>
          <ClayCard as="section" className={formStyles.card}>
            <h2 className={formStyles.subtitle}>{to('delivery')}</h2>
            <p className={formStyles.lead}>
              <bdi dir="ltr">{order.name}</bdi> · <bdi dir="ltr">{order.phone}</bdi> ·{' '}
              <bdi>{localText(order.cityEn, order.cityUr, locale)}</bdi>
            </p>
          </ClayCard>
          <ClayCard as="section" className={formStyles.card}>
            <h2 className={formStyles.subtitle}>{to('items')}</h2>
            <OrderLines lines={order.lines} label={to('items')} />
          </ClayCard>
        </div>
      </div>
    </div>
  );
}
