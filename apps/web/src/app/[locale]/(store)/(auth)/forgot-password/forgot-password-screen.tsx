'use client';

import { CustomerAuthRules, type Locale } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ClayButton } from '@/components/clay';
import { CodeForm } from '@/components/store/code-form';
import { ErrorNotice } from '@/components/store/error-notice';
import { TextField } from '@/components/store/form-fields';
import { Notice } from '@/components/store/notice';
import { PasswordChanged } from '@/components/store/password-changed';
import styles from '@/components/store/store-form.module.scss';
import {
  useCustomerForgotPasswordMutation,
  useResetWithCodeMutation,
} from '@/features/account/account-api';
import { identifierSchema } from '@/forms/customer';
import { Link } from '@/i18n/navigation';

/** A reset link by email, or a code by text message and the new password right here. */
export function ForgotPasswordScreen() {
  const t = useTranslations('store.auth.forgot');
  const tr = useTranslations('store.auth.reset');
  const tc = useTranslations('store.auth.checkEmail');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const [forgot, { error }] = useCustomerForgotPasswordMutation();
  const [resetWithCode] = useResetWithCodeMutation();
  const [step, setStep] = useState<'ask' | 'emailed' | 'code' | 'done'>('ask');
  const schema = useMemo(() => identifierSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { identifier: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const { identifier } = schema.cast(values);
      const email = identifier.includes('@');
      const sent = await forgot(
        email ? { email: identifier, locale } : { phone: identifier, locale },
      )
        .unwrap()
        .then(() => true)
        .catch(() => false);
      if (sent) setStep(email ? 'emailed' : 'code');
    },
  });
  const phone = formik.values.identifier.trim();

  if (step === 'done') return <PasswordChanged />;
  return (
    <>
      <h1 className={styles.title}>{t('title')}</h1>
      {step === 'emailed' ? (
        <Notice tone="success" title={tc('title')}>
          {tc('reset', { minutes: CustomerAuthRules.PASSWORD_RESET_LINK_MINUTES })}
        </Notice>
      ) : null}
      {step === 'code' ? (
        <CodeForm
          phone={phone}
          withPassword
          submitLabel={tr('submit')}
          onSubmit={async ({ code, password }) => {
            await resetWithCode({ phone, code, password }).unwrap();
            setStep('done');
          }}
          onResend={() => forgot({ phone, locale }).unwrap()}
          onChangePhone={() => setStep('ask')}
        />
      ) : null}
      {step === 'ask' ? (
        <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
          <p className={styles.lead}>{t('lead')}</p>
          <ErrorNotice error={error} />
          <TextField
            formik={formik}
            name="identifier"
            label={t('identifier')}
            autoComplete="username"
            autoCapitalize="none"
            dir="ltr"
            required
          />
          <ClayButton type="submit" variant="accent" block disabled={formik.isSubmitting}>
            {t('submit')}
          </ClayButton>
        </form>
      ) : null}
      <Link href="/login" className={styles.link}>
        {t('back')}
      </Link>
    </>
  );
}
