'use client';

import { useTranslations } from 'next-intl';
import { ClayButtonLink } from '@/components/clay';
import { ErrorNotice } from '@/components/store/error-notice';
import { OrderCard } from '@/components/store/order-card';
import { Pagination } from '@/components/store/pagination';
import formStyles from '@/components/store/store-form.module.scss';
import { useAccountOrdersQuery } from '@/features/orders/orders-api';
import { type ListingParams } from '@/features/storefront/listing-params';
import { ACCOUNT_ORDERS_PATH } from '@/features/storefront/store-paths';

/** The customer's orders, newest first. */
export function OrdersScreen({ params }: { params: ListingParams }) {
  const t = useTranslations('store.account.orders');
  const { data, error } = useAccountOrdersQuery(params.page, { refetchOnMountOrArgChange: true });
  return (
    <>
      <h1 className={formStyles.title}>{t('title')}</h1>
      <ErrorNotice error={error} />
      {!data && !error ? <p role="status">{t('loading')}</p> : null}
      {data?.meta.total === 0 ? (
        <>
          <p className={formStyles.lead}>{t('empty')}</p>
          <div>
            <ClayButtonLink href="/">{t('browse')}</ClayButtonLink>
          </div>
        </>
      ) : null}
      {data?.items.map((order) => (
        <OrderCard key={order.orderNumber} order={order} />
      ))}
      {data ? (
        <Pagination
          path={ACCOUNT_ORDERS_PATH}
          params={params}
          pages={Math.ceil(data.meta.total / data.meta.pageSize)}
        />
      ) : null}
    </>
  );
}
