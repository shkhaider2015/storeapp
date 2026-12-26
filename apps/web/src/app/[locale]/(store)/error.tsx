'use client';

import * as Sentry from '@sentry/nextjs';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { ClayButton } from '@/components/clay';
import styles from './error.module.scss';

/** A page that failed, e.g. while the API is unreachable. */
export default function StoreError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('common.error');
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t('title')}</h1>
      <p>{t('description')}</p>
      <ClayButton onClick={reset}>{t('retry')}</ClayButton>
    </div>
  );
}
