'use client';

import {
  CodProblem,
  ErrorCode,
  formatDateTime,
  formatMoney,
  type Locale,
  PaymentAttemptStatus,
} from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { ClayButton, ClayCard } from '@/components/clay';
import { type Order } from '@/features/orders/orders-api';
import { isApiError } from '@/lib/api/api-error';
import { useSecondsLeft } from '@/lib/use-seconds-left';
import { ErrorNotice } from './error-notice';
import { Notice } from './notice';
import styles from './store-form.module.scss';

type Payable = Pick<
  Order,
  'total' | 'codTotal' | 'payUntil' | 'lastAttempt' | 'canPay' | 'canSwitchToCod'
>;

const { PENDING, FAILED, CANCELLED, EXPIRED } = PaymentAttemptStatus;

/** An order that waits for its payment: how the last try went, and what can be done now. */
export function OrderPaymentPanel({
  order,
  error,
  busy = false,
  onPay,
  onCheck,
  onSwitchToCod,
}: {
  order: Payable;
  /** Of the last thing asked for here. */
  error?: unknown;
  busy?: boolean;
  onPay: () => void;
  onCheck: () => void;
  onSwitchToCod: () => void;
}) {
  const t = useTranslations('store.order.pay');
  const tp = useTranslations('store.checkout.payment');
  const locale = useLocale() as Locale;
  const { lastAttempt, payUntil } = order;
  const seconds = useSecondsLeft(payUntil ? Date.parse(payUntil) : 0);
  const pending = lastAttempt === PENDING;
  const failed = lastAttempt === FAILED || lastAttempt === EXPIRED;
  const codProblem =
    isApiError(error) && error.code === ErrorCode.COD_NOT_AVAILABLE
      ? Object.values(CodProblem).find((problem) =>
          error.details.some(({ message }) => message === problem),
        )
      : undefined;
  return (
    <ClayCard as="section" className={styles.card} aria-labelledby="pay-title">
      <h2 id="pay-title" className={styles.subtitle}>
        {t('title')}
      </h2>
      {failed ? (
        <Notice tone="error" title={t('failedTitle')}>
          {t('failed')}
        </Notice>
      ) : lastAttempt === CANCELLED ? (
        <Notice>{t('cancelled')}</Notice>
      ) : pending ? (
        <Notice>
          <span>{t('pending')}</span>
          <span>
            <button type="button" className={styles.linkButton} disabled={busy} onClick={onCheck}>
              {t('check')}
            </button>
          </span>
        </Notice>
      ) : null}
      {payUntil && seconds > 0 ? (
        <p className={styles.lead}>
          {t.rich('until', {
            time: () => <bdi>{formatDateTime(payUntil, locale, 'time')}</bdi>,
            left: () => (
              // Read out once, not every second.
              <strong aria-hidden>
                <bdi dir="ltr">{clock(seconds)}</bdi>
              </strong>
            ),
          })}
        </p>
      ) : (
        <p className={styles.lead}>{t('over')}</p>
      )}
      <ErrorNotice
        error={error}
        texts={codProblem ? { [ErrorCode.COD_NOT_AVAILABLE]: tp(`problem.${codProblem}`) } : {}}
      />
      <div className={styles.actions}>
        {order.canPay ? (
          <ClayButton variant="accent" disabled={busy || seconds === 0} onClick={onPay}>
            {/* One piece: the button lays its children out in a row. */}
            <span>
              {t.rich(lastAttempt && !pending ? 'again' : 'now', {
                amount: () => <bdi>{formatMoney(order.total, locale)}</bdi>,
              })}
            </span>
          </ClayButton>
        ) : null}
        {order.canSwitchToCod ? (
          <ClayButton variant="neutral" disabled={busy || seconds === 0} onClick={onSwitchToCod}>
            <span>
              {t.rich('switch', {
                amount: () => <bdi>{formatMoney(order.codTotal, locale)}</bdi>,
              })}
            </span>
          </ClayButton>
        ) : null}
      </div>
      {order.canSwitchToCod && order.codTotal > order.total ? (
        <p className={styles.lead}>
          {t.rich('codFee', {
            amount: () => <bdi>{formatMoney(order.codTotal - order.total, locale)}</bdi>,
          })}
        </p>
      ) : null}
    </ClayCard>
  );
}

/** 9:05 */
function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
