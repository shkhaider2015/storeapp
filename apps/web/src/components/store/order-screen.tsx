'use client';

import {
  CustomerOrderStatus,
  formatDateTime,
  formatMoney,
  type Locale,
  PaymentMethod,
  PaymentStatus,
} from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { ClayButton, ClayButtonLink, ClayCard } from '@/components/clay';
import {
  type Order,
  useCancelOrderMutation,
  useOrderQuery,
  usePayOrderMutation,
  useSwitchToCodMutation,
  useVerifyPaymentMutation,
} from '@/features/orders/orders-api';
import { TRACK_PATH, trackingPath } from '@/features/storefront/store-paths';
import { Link } from '@/i18n/navigation';
import { isApiError } from '@/lib/api/api-error';
import { ErrorNotice } from './error-notice';
import { Notice } from './notice';
import { OrderAddress } from './order-address';
import { OrderAmounts } from './order-amounts';
import { OrderCancel } from './order-cancel';
import { OrderLines } from './order-lines';
import { OrderPaymentPanel } from './order-payment-panel';
import styles from './order-screen.module.scss';
import { OrderTimeline } from './order-timeline';
import formStyles from './store-form.module.scss';

const MONEY_TO_RETURN: readonly PaymentStatus[] = [PaymentStatus.PAID];

/** An order, for whoever placed it: pay, change to cash on delivery, cancel, follow. */
export function OrderScreen({ orderNumber }: { orderNumber: string }) {
  const t = useTranslations('store.order');
  const locale = useLocale() as Locale;
  // It may have moved on since: paid, packed, or given up by us.
  const {
    data: order,
    error,
    refetch,
  } = useOrderQuery(orderNumber, { refetchOnMountOrArgChange: true });

  if (order) return <OrderDetails order={order} />;
  if (isApiError(error) && error.status === 404) {
    const here = `/${locale}/order/${encodeURIComponent(orderNumber)}`;
    return (
      <ClayCard as="section" className={formStyles.card}>
        <h1 className={formStyles.title}>{t('notFound.title')}</h1>
        <p className={formStyles.lead}>{t('notFound.lead')}</p>
        <div className={formStyles.actions}>
          <ClayButtonLink href={`/login?next=${encodeURIComponent(here)}`}>
            {t('notFound.signIn')}
          </ClayButtonLink>
          <ClayButtonLink href={TRACK_PATH} variant="neutral">
            {t('notFound.track')}
          </ClayButtonLink>
        </div>
      </ClayCard>
    );
  }
  if (error) {
    return (
      <div className={styles.page}>
        <ErrorNotice error={error} />
        <div>
          <ClayButton onClick={() => void refetch()}>{t('retry')}</ClayButton>
        </div>
      </div>
    );
  }
  return <p role="status">{t('loading')}</p>;
}

function OrderDetails({ order }: { order: Order }) {
  const t = useTranslations('store.order');
  const locale = useLocale() as Locale;
  const { orderNumber, status, paymentMethod, paymentStatus } = order;
  const [pay, paying] = usePayOrderMutation();
  const [check, checking] = useVerifyPaymentMutation();
  const [switchToCod, switching] = useSwitchToCodMutation();
  const [cancel, cancelling] = useCancelOrderMutation();

  const awaiting = status === CustomerOrderStatus.AWAITING_PAYMENT;
  const isNew = status === CustomerOrderStatus.PLACED;
  const refundDue =
    status === CustomerOrderStatus.CANCELLED && MONEY_TO_RETURN.includes(paymentStatus);
  const payNow = async () => {
    [paying, checking, switching].forEach(({ reset }) => reset());
    const page = await pay(orderNumber)
      .unwrap()
      .catch(() => null);
    if (page) window.location.assign(page.redirectUrl);
  };

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={formStyles.title}>
          {t.rich(isNew ? 'thanks' : 'title', {
            number: () => <bdi dir="ltr">{orderNumber}</bdi>,
          })}
        </h1>
        <p className={formStyles.lead}>
          {isNew
            ? t.rich('thanksLead', { phone: () => <bdi dir="ltr">{order.contactPhoneE164}</bdi> })
            : t('placedAt', { time: formatDateTime(order.placedAt, locale, 'dateTime') })}
        </p>
      </header>

      {awaiting ? (
        <OrderPaymentPanel
          order={order}
          error={paying.error ?? switching.error ?? checking.error}
          // Until the browser has left for the gateway's page.
          busy={paying.isLoading || paying.isSuccess || checking.isLoading || switching.isLoading}
          onPay={() => void payNow()}
          onCheck={() => void check(orderNumber)}
          onSwitchToCod={() => {
            paying.reset();
            void switchToCod(orderNumber);
          }}
        />
      ) : null}
      {refundDue ? <Notice>{t('refundDue')}</Notice> : null}

      <div className={styles.layout}>
        <div className={styles.column}>
          <ClayCard as="section" className={formStyles.card}>
            <h2 className={formStyles.subtitle}>{t('items')}</h2>
            <OrderLines lines={order.lines} label={t('items')} />
            <OrderAmounts amounts={order} couponCode={order.couponCode} />
          </ClayCard>
        </div>
        <div className={styles.column}>
          <ClayCard as="section" className={formStyles.card}>
            <h2 className={formStyles.subtitle}>{t('timeline')}</h2>
            <OrderTimeline timeline={order.timeline} status={status} />
            {awaiting ? null : (
              <Link href={trackingPath(order.trackingToken)} className={formStyles.link}>
                {t('trackingLink')}
              </Link>
            )}
          </ClayCard>
          <ClayCard as="section" className={formStyles.card}>
            <h2 className={formStyles.subtitle}>{t('delivery')}</h2>
            <OrderAddress address={order.address} />
            {order.customerNote ? (
              <p className={formStyles.lead}>
                {t.rich('note', { note: () => <bdi>{order.customerNote}</bdi> })}
              </p>
            ) : null}
            <h2 className={formStyles.subtitle}>{t('payment')}</h2>
            <p className={formStyles.lead}>
              {paymentMethod === PaymentMethod.COD &&
              paymentStatus === PaymentStatus.COD_PENDING ? (
                t.rich('payOnDelivery', {
                  amount: () => <bdi>{formatMoney(order.total, locale)}</bdi>,
                })
              ) : (
                <>
                  {t(`method.${paymentMethod}`)} · {t(`paymentStatus.${paymentStatus}`)}
                </>
              )}
            </p>
          </ClayCard>
        </div>
      </div>
      {order.canCancel ? (
        <OrderCancel
          paid={paymentStatus === PaymentStatus.PAID}
          error={cancelling.error}
          onCancel={(input) => cancel({ orderNumber, ...input })}
        />
      ) : null}
    </div>
  );
}
