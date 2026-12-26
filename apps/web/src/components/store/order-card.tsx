'use client';

import { formatDateTime, formatMoney, type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { MediaImage } from '@/components/common/media-image';
import { ClayCard } from '@/components/clay';
import { localName } from '@/features/catalog/localized';
import { type OrderSummary } from '@/features/orders/orders-api';
import { accountOrderPath } from '@/features/storefront/store-paths';
import { Link } from '@/i18n/navigation';
import styles from './order-card.module.scss';
import formStyles from './store-form.module.scss';

/** One order in the account's list. */
export function OrderCard({ order }: { order: OrderSummary }) {
  const t = useTranslations('store.account.orders');
  const ts = useTranslations('store.order.status');
  const locale = useLocale() as Locale;
  const { orderNumber, firstItem, itemCount, status } = order;
  const others = itemCount - firstItem.quantity;
  return (
    <ClayCard as="article" className={styles.card}>
      <div className={styles.picture}>
        {firstItem.image?.renditions.length ? (
          <MediaImage image={firstItem.image} alt="" fill sizes="72px" />
        ) : null}
      </div>
      <div className={styles.text}>
        <h2 className={styles.title}>
          <Link href={accountOrderPath(orderNumber)} className={formStyles.link}>
            <bdi dir="ltr">{orderNumber}</bdi>
          </Link>
          <span className={styles.badge}>{ts(status)}</span>
        </h2>
        <span>
          <bdi>{localName(firstItem, locale)}</bdi>
          {others > 0 ? ` ${t('andMore', { count: others })}` : null}
        </span>
        <span className={formStyles.lead}>
          {formatDateTime(order.placedAt, locale, 'date')} ·{' '}
          <bdi>{formatMoney(order.total, locale)}</bdi>
        </span>
      </div>
    </ClayCard>
  );
}
