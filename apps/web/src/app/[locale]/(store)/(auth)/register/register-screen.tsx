'use client';

import { Limits, type Locale } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ClayButton } from '@/components/clay';
import { ErrorNotice } from '@/components/store/error-notice';
import { TextField } from '@/components/store/form-fields';
import { Notice } from '@/components/store/notice';
import styles from '@/components/store/store-form.module.scss';
import { useRegisterByEmailMutation } from '@/features/account/account-api';
import { registerSchema } from '@/forms/customer';
import { serverFieldErrors } from '@/forms/server-errors';
import { Link } from '@/i18n/navigation';
import { isApiError } from '@/lib/api/api-error';

/** Sign up with an email address and a password. Phone numbers sign up on the login page. */
export function RegisterScreen() {
  const t = useTranslations('store.auth.register');
  const tp = useTranslations('store.auth.password');
  const tc = useTranslations('store.auth.checkEmail');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const [register, { error }] = useRegisterByEmailMutation();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const schema = useMemo(() => registerSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { fullName: '', email: '', password: '', confirmPassword: '' },
    validationSchema: schema,
    onSubmit: async (values, helpers) => {
      const { fullName, email, password } = schema.cast(values);
      try {
        await register({ fullName, email, password, locale }).unwrap();
        setSentTo(email);
      } catch (err) {
        const mapped =
          isApiError(err) &&
          serverFieldErrors<typeof values>(err, tv, ['fullName', 'email', 'password']);
        if (mapped) helpers.setErrors(mapped.errors);
      }
    },
  });

  if (sentTo) {
    return (
      <>
        <h1 className={styles.title}>{tc('title')}</h1>
        <Notice tone="success">
          {tc.rich('register', { email: () => <bdi dir="ltr">{sentTo}</bdi> })}
        </Notice>
        <Link href="/login" className={styles.link}>
          {t('signIn')}
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className={styles.title}>{t('title')}</h1>
      <p className={styles.lead}>
        {t('lead')}{' '}
        <Link href="/login" className={styles.link}>
          {t('withPhone')}
        </Link>
      </p>
      <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
        <ErrorNotice error={error} />
        <TextField
          formik={formik}
          name="fullName"
          label={t('fullName')}
          autoComplete="name"
          required
        />
        <TextField
          formik={formik}
          name="email"
          label={t('email')}
          type="email"
          autoComplete="email"
          dir="ltr"
          required
        />
        <TextField
          formik={formik}
          name="password"
          label={t('password')}
          hint={tp('rules', { min: Limits.PASSWORD_MIN })}
          type="password"
          autoComplete="new-password"
          dir="ltr"
          required
        />
        <TextField
          formik={formik}
          name="confirmPassword"
          label={tp('confirm')}
          type="password"
          autoComplete="new-password"
          dir="ltr"
          required
        />
        <ClayButton type="submit" variant="accent" block disabled={formik.isSubmitting}>
          {t('submit')}
        </ClayButton>
      </form>
      <p className={styles.lead}>
        {t('haveAccount')}{' '}
        <Link href="/login" className={styles.link}>
          {t('signIn')}
        </Link>
      </p>
    </>
  );
}
