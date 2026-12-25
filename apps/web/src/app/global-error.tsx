'use client';

import * as Sentry from '@sentry/nextjs';
import { isLocale, LOCALE_DIRECTION } from '@storeapp/shared';
import { useEffect } from 'react';
import en from '@/i18n/messages/en.json';
import ur from '@/i18n/messages/ur.json';
import styles from './global-error.module.scss';

/**
 * Last-resort boundary when the root layout itself fails: no providers, so it reads the
 * locale from the URL and its strings straight from the message files.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  const prefix = typeof window === 'undefined' ? 'en' : window.location.pathname.split('/')[1];
  const locale = prefix && isLocale(prefix) ? prefix : 'en';
  const t = (locale === 'ur' ? ur : en).common.error;
  return (
    <html lang={locale} dir={LOCALE_DIRECTION[locale]}>
      <body>
        <main className={styles.page}>
          <h1>{t.title}</h1>
          <p>{t.description}</p>
          <button type="button" onClick={reset}>
            {t.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
