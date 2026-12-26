'use client';

import { CustomerAuthRules, ErrorCode } from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { ClayButton, ClayButtonLink, ClayInput } from '@/components/clay';
import { ErrorNotice } from '@/components/store/error-notice';
import { Notice } from '@/components/store/notice';
import styles from '@/components/store/store-form.module.scss';
import {
  useLazyCustomerProfileQuery,
  useVerifyEmailMutation,
} from '@/features/account/account-api';
import { useCustomerSignedIn } from '@/features/account/use-customer-sign-in';
import { type ApiErrorCode, isApiError } from '@/lib/api/api-error';
import { readCookie } from '@/lib/api/cookies';
import { CUSTOMER_CSRF_COOKIE } from '@/lib/customer-paths';
import { useLinkToken } from '@/lib/use-link-token';

/**
 * Confirms an email address. A signed-in customer only presses the button; others show the
 * account is theirs with its password, which also signs them in.
 */
export function VerifyEmailScreen() {
  const t = useTranslations('store.auth.verify');
  const tl = useTranslations('store.auth.login');
  const tv = useTranslations('validation');
  const token = useLinkToken();
  const start = useCustomerSignedIn();
  const [loadProfile] = useLazyCustomerProfileQuery();
  const [verify, { error }] = useVerifyEmailMutation();
  const [askPassword, setAskPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  // Kept here: signing in clears everything RTK Query holds, the answer included.
  const [confirmed, setConfirmed] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    if (askPassword && !password) return setMissing(true);
    setMissing(false);
    setBusy(true);
    try {
      // Renews an expired access token first: this endpoint takes one but never asks for it.
      if (!askPassword && readCookie(CUSTOMER_CSRF_COOKIE)) await loadProfile();
      const { customer } = await verify({ token, ...(askPassword && { password }) }).unwrap();
      start(customer);
      setConfirmed(customer.email);
    } catch (err) {
      if (isApiError(err) && err.code === ErrorCode.PASSWORD_REQUIRED) setAskPassword(true);
    } finally {
      setBusy(false);
    }
  };

  if (confirmed) {
    return (
      <>
        <h1 className={styles.title}>{t('doneTitle')}</h1>
        <Notice tone="success">
          {t.rich('doneDescription', { email: () => <bdi dir="ltr">{confirmed}</bdi> })}
        </Notice>
        <ClayButtonLink href="/account" variant="accent" block>
          {t('continue')}
        </ClayButtonLink>
      </>
    );
  }

  const code: ApiErrorCode | null = isApiError(error) ? error.code : null;
  if (token === null || code === ErrorCode.LINK_INVALID) {
    return (
      <>
        <h1 className={styles.title}>{t('invalidTitle')}</h1>
        <Notice tone="error">
          {t('invalidDescription', { hours: CustomerAuthRules.EMAIL_VERIFY_LINK_HOURS })}
        </Notice>
        <ClayButtonLink href="/login" block>
          {t('signIn')}
        </ClayButtonLink>
      </>
    );
  }
  if (code === ErrorCode.UNAUTHENTICATED) {
    return (
      <>
        <h1 className={styles.title}>{t('title')}</h1>
        <Notice>{t('signInFirst')}</Notice>
        <ClayButtonLink href="/login" block>
          {t('signIn')}
        </ClayButtonLink>
      </>
    );
  }
  return (
    <>
      <h1 className={styles.title}>{t('title')}</h1>
      <p className={styles.lead}>{askPassword ? t('passwordLead') : t('lead')}</p>
      <form onSubmit={(event) => void submit(event)} noValidate className={styles.form}>
        <ErrorNotice
          error={error}
          hide={[ErrorCode.PASSWORD_REQUIRED]}
          texts={{ [ErrorCode.INVALID_CREDENTIALS]: t('wrongPassword') }}
        />
        {askPassword ? (
          <ClayInput
            label={tl('password')}
            type="password"
            autoComplete="current-password"
            dir="ltr"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={missing ? tv('required') : undefined}
          />
        ) : null}
        <ClayButton type="submit" variant="accent" block disabled={busy || !token}>
          {t('submit')}
        </ClayButton>
      </form>
    </>
  );
}
