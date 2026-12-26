'use client';

import {
  CustomerOrderStatus,
  ErrorCode,
  PaymentAttemptStatus,
  PaymentRules,
} from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { ClayCard } from '@/components/clay';
import styles from '@/components/store/store-form.module.scss';
import { useVerifyPaymentMutation } from '@/features/orders/orders-api';
import { orderPath } from '@/features/storefront/store-paths';
import { useRouter } from '@/i18n/navigation';
import { isApiError } from '@/lib/api/api-error';

/** A little longer than the API waits between two questions to the gateway. */
const EVERY_MS = PaymentRules.CUSTOMER_VERIFY_SECONDS * 1000 + 500;
/** Then the order page says that we do not know yet, and offers to look again. */
const TRIES = 8;

/** Waits until the gateway knows how the payment went, then opens the order. */
export function ReturnScreen({ orderNumber }: { orderNumber: string }) {
  const t = useTranslations('store.checkout.return');
  const router = useRouter();
  const [verify] = useVerifyPaymentMutation();

  useEffect(() => {
    let left = false;
    const known = async () => {
      try {
        const { status, lastAttempt } = await verify(orderNumber).unwrap();
        return (
          status !== CustomerOrderStatus.AWAITING_PAYMENT ||
          lastAttempt !== PaymentAttemptStatus.PENDING
        );
      } catch (err) {
        // Not this browser's order: the order page explains. Anything else may pass.
        return isApiError(err) && err.code === ErrorCode.NOT_FOUND;
      }
    };
    const wait = async () => {
      for (let i = 0; i < TRIES && !left; i++) {
        if (await known()) break;
        await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
      }
      if (!left) router.replace(orderPath(orderNumber));
    };
    void wait();
    return () => {
      left = true;
    };
  }, [orderNumber, router, verify]);

  return (
    <div className={styles.page}>
      <ClayCard as="section" className={styles.card}>
        <h1 className={styles.title}>{t('title')}</h1>
        <p role="status" className={styles.lead}>
          {t('lead')}
        </p>
      </ClayCard>
    </div>
  );
}
