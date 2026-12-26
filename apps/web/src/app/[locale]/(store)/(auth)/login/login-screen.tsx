'use client';

import { ErrorCode, type Locale } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ClayButton, ClayChip } from '@/components/clay';
import { CodeForm } from '@/components/store/code-form';
import { ErrorNotice } from '@/components/store/error-notice';
import { TextField } from '@/components/store/form-fields';
import { PhoneForm } from '@/components/store/phone-form';
import styles from '@/components/store/store-form.module.scss';
import {
  type CustomerProfile,
  useCustomerLoginMutation,
  useLoginWithCodeMutation,
  useRequestLoginCodeMutation,
} from '@/features/account/account-api';
import { useCustomerSignedIn } from '@/features/account/use-customer-sign-in';
import { customerLoginSchema } from '@/forms/customer';
import { Link } from '@/i18n/navigation';
import { safeStoreNext } from '@/lib/customer-paths';

type OnSignedIn = (customer: CustomerProfile) => void;

/** Sign in with a code to the phone (which also signs up), or with a password. */
export function LoginScreen() {
  const t = useTranslations('store.auth.login');
  const locale = useLocale() as Locale;
  const search = useSearchParams();
  const router = useRouter();
  const start = useCustomerSignedIn();
  const [method, setMethod] = useState<'phone' | 'password'>('phone');

  const onSignedIn: OnSignedIn = (customer) => {
    start(customer);
    router.replace(safeStoreNext(locale, search.get('next')));
  };

  return (
    <>
      <h1 className={styles.title}>{t('title')}</h1>
      <div role="group" aria-label={t('methods')} className={styles.methods}>
        <ClayChip selected={method === 'phone'} onClick={() => setMethod('phone')}>
          {t('withPhone')}
        </ClayChip>
        <ClayChip selected={method === 'password'} onClick={() => setMethod('password')}>
          {t('withPassword')}
        </ClayChip>
      </div>
      {method === 'phone' ? (
        <PhoneLogin onSignedIn={onSignedIn} />
      ) : (
        <PasswordLogin onSignedIn={onSignedIn} />
      )}
      <p className={styles.lead}>
        {t('noAccount')}{' '}
        <Link href="/register" className={styles.link}>
          {t('register')}
        </Link>
      </p>
    </>
  );
}

function PhoneLogin({ onSignedIn }: { onSignedIn: OnSignedIn }) {
  const t = useTranslations('store.auth.login');
  const locale = useLocale() as Locale;
  const [requestCode] = useRequestLoginCodeMutation();
  const [loginWithCode] = useLoginWithCodeMutation();
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <CodeForm
        phone={phone}
        submitLabel={t('submit')}
        onSubmit={async ({ code }) => {
          const { customer } = await loginWithCode({ phone, code, locale }).unwrap();
          onSignedIn(customer);
        }}
        onResend={() => requestCode({ phone, locale }).unwrap()}
        onChangePhone={() => setSent(false)}
      />
    );
  }
  return (
    <>
      <p className={styles.lead}>{t('phoneLead')}</p>
      <PhoneForm
        initialPhone={phone}
        onSubmit={async (value) => {
          await requestCode({ phone: value, locale }).unwrap();
          setPhone(value);
          setSent(true);
        }}
      />
    </>
  );
}

function PasswordLogin({ onSignedIn }: { onSignedIn: OnSignedIn }) {
  const t = useTranslations('store.auth.login');
  const tv = useTranslations('validation');
  const [login, { error }] = useCustomerLoginMutation();
  const schema = useMemo(() => customerLoginSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { identifier: '', password: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const result = await login(schema.cast(values))
        .unwrap()
        .catch(() => null);
      if (result) onSignedIn(result.customer);
    },
  });
  return (
    <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
      <ErrorNotice error={error} texts={{ [ErrorCode.INVALID_CREDENTIALS]: t('wrong') }} />
      <TextField
        formik={formik}
        name="identifier"
        label={t('identifier')}
        autoComplete="username"
        autoCapitalize="none"
        dir="ltr"
        required
      />
      <TextField
        formik={formik}
        name="password"
        label={t('password')}
        type="password"
        autoComplete="current-password"
        dir="ltr"
        required
      />
      <ClayButton type="submit" variant="accent" block disabled={formik.isSubmitting}>
        {t('submit')}
      </ClayButton>
      <Link href="/forgot-password" className={styles.link}>
        {t('forgot')}
      </Link>
    </form>
  );
}
