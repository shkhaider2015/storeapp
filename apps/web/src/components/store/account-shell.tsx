'use client';

import { type Locale } from '@storeapp/shared';
import { usePathname as useFullPathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect } from 'react';
import { ClayButton } from '@/components/clay';
import { useCustomerLogoutMutation, useCustomerProfileQuery } from '@/features/account/account-api';
import { Link, usePathname } from '@/i18n/navigation';
import { isApiError } from '@/lib/api/api-error';
import { clearCustomerSessionHint, customerLoginPath } from '@/lib/customer-paths';
import { useAppSelector } from '@/store/hooks';
import styles from './account-shell.module.scss';
import { ErrorNotice } from './error-notice';

const PAGES = [
  { key: 'profile', href: '/account' },
  { key: 'addresses', href: '/account/addresses' },
] as const;

/** Leaves with a full page load, so nothing from this session stays in memory. */
function leaveTo(url: string) {
  clearCustomerSessionHint();
  window.location.replace(url);
}

/** Menu around the account pages. Shows them once the customer is known. */
export function AccountShell({ children }: { children: ReactNode }) {
  const t = useTranslations('store.account.shell');
  const locale = useLocale() as Locale;
  const path = usePathname();
  const fullPath = useFullPathname();
  const sessionEnded = useAppSelector((state) => state.auth.customerSessionEnded);
  const { data: customer, error, refetch } = useCustomerProfileQuery();
  const [logout, { isLoading: leaving }] = useCustomerLogoutMutation();
  const signedOut = sessionEnded || (isApiError(error) && error.status === 401);

  useEffect(() => {
    if (signedOut) leaveTo(customerLoginPath(locale, fullPath));
  }, [signedOut, fullPath, locale]);

  const signOut = async () => {
    await logout()
      .unwrap()
      .catch(() => undefined);
    leaveTo(`/${locale}`);
  };

  if (!customer || signedOut) {
    return error && !signedOut ? (
      <div className={styles.waiting}>
        <ErrorNotice error={error} />
        <ClayButton onClick={() => void refetch()}>{t('retry')}</ClayButton>
      </div>
    ) : (
      <p role="status" className={styles.waiting}>
        {t('loading')}
      </p>
    );
  }
  return (
    <div className={styles.shell}>
      <nav aria-label={t('menu')} className={styles.nav}>
        {PAGES.map(({ key, href }) => (
          <Link
            key={key}
            href={href}
            className={styles.item}
            aria-current={path === href ? 'page' : undefined}
          >
            {t(key)}
          </Link>
        ))}
        <button
          type="button"
          className={styles.item}
          disabled={leaving}
          onClick={() => void signOut()}
        >
          {t('signOut')}
        </button>
      </nav>
      <div className={styles.content}>{children}</div>
    </div>
  );
}
