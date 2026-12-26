'use client';

import { ErrorCode, Limits, type Locale } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useMemo, useState } from 'react';
import { ClayButton, ClayCard } from '@/components/clay';
import { CodeForm } from '@/components/store/code-form';
import { ErrorNotice } from '@/components/store/error-notice';
import { TextField } from '@/components/store/form-fields';
import { Notice } from '@/components/store/notice';
import { PhoneForm } from '@/components/store/phone-form';
import formStyles from '@/components/store/store-form.module.scss';
import {
  type CustomerProfile,
  useConfirmPhoneChangeMutation,
  useRequestEmailChangeMutation,
  useRequestPhoneChangeMutation,
  useSetCustomerPasswordMutation,
} from '@/features/account/account-api';
import { customerEmailSchema, customerPasswordSchema } from '@/forms/customer';
import { isApiError } from '@/lib/api/api-error';
import styles from './sign-in-methods.module.scss';

type Open = 'phone' | 'email' | 'password' | null;

/** The phone number, email address and password of the account; one is changed at a time. */
export function SignInMethods({ customer }: { customer: CustomerProfile }) {
  const t = useTranslations('store.account.signIn');
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<ReactNode>(null);

  const start = (method: Open) => {
    setNotice(null);
    setOpen(method);
  };
  const finish = (message: ReactNode) => {
    setNotice(message);
    setOpen(null);
  };

  const row = (method: 'phone' | 'email' | 'password', value: ReactNode, form: ReactNode) => (
    <div className={styles.row}>
      <div className={styles.summary}>
        <div>
          <h3 className={styles.name}>{t(`${method}.title`)}</h3>
          {value ?? <span className={styles.none}>{t('none')}</span>}
        </div>
        <button
          type="button"
          className={formStyles.linkButton}
          aria-expanded={open === method}
          aria-label={open === method ? undefined : t(`${method}.${value ? 'change' : 'add'}`)}
          onClick={() => start(open === method ? null : method)}
        >
          {open === method ? t('cancel') : value ? t('change') : t('add')}
        </button>
      </div>
      {open === method ? <div className={styles.form}>{form}</div> : null}
    </div>
  );

  return (
    <ClayCard as="section" className={formStyles.card}>
      <h2 className={formStyles.subtitle}>{t('title')}</h2>
      <p className={formStyles.lead}>{t('lead')}</p>
      {notice ? <Notice tone="success">{notice}</Notice> : null}
      {row(
        'phone',
        customer.phoneE164 ? <bdi dir="ltr">{customer.phoneE164}</bdi> : null,
        <PhoneChange onDone={() => finish(t('phone.saved'))} />,
      )}
      {row(
        'email',
        customer.email ? <bdi dir="ltr">{customer.email}</bdi> : null,
        <EmailChange
          onDone={(email) =>
            finish(t.rich('email.sent', { email: () => <bdi dir="ltr">{email}</bdi> }))
          }
        />,
      )}
      {row(
        'password',
        customer.hasPassword ? <span>{t('password.isSet')}</span> : null,
        <PasswordChange
          hasPassword={customer.hasPassword}
          onDone={() => finish(t('password.saved'))}
        />,
      )}
    </ClayCard>
  );
}

function PhoneChange({ onDone }: { onDone: () => void }) {
  const t = useTranslations('store.account.signIn');
  const locale = useLocale() as Locale;
  const [request] = useRequestPhoneChangeMutation();
  const [confirm] = useConfirmPhoneChangeMutation();
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState(false);
  if (!sent) {
    return (
      <PhoneForm
        initialPhone={phone}
        onSubmit={async (value) => {
          await request({ phone: value, locale }).unwrap();
          setPhone(value);
          setSent(true);
        }}
      />
    );
  }
  return (
    <CodeForm
      phone={phone}
      submitLabel={t('phone.submit')}
      onSubmit={async ({ code }) => {
        await confirm({ phone, code }).unwrap();
        onDone();
      }}
      onResend={() => request({ phone, locale }).unwrap()}
      onChangePhone={() => setSent(false)}
    />
  );
}

function EmailChange({ onDone }: { onDone: (email: string) => void }) {
  const t = useTranslations('store.account.signIn.email');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const [request, { error }] = useRequestEmailChangeMutation();
  const schema = useMemo(() => customerEmailSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { email: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const { email } = schema.cast(values);
      const sent = await request({ email, locale })
        .unwrap()
        .then(() => true)
        .catch(() => false);
      if (sent) onDone(email);
    },
  });
  return (
    <form onSubmit={formik.handleSubmit} noValidate className={formStyles.form}>
      <ErrorNotice error={error} />
      <TextField
        formik={formik}
        name="email"
        label={t('label')}
        type="email"
        autoComplete="email"
        dir="ltr"
        required
      />
      <ClayButton type="submit" disabled={formik.isSubmitting}>
        {t('submit')}
      </ClayButton>
    </form>
  );
}

function PasswordChange({ hasPassword, onDone }: { hasPassword: boolean; onDone: () => void }) {
  const t = useTranslations('store.account.signIn.password');
  const tp = useTranslations('store.auth.password');
  const tv = useTranslations('validation');
  const [setPassword, { error }] = useSetCustomerPasswordMutation();
  const schema = useMemo(() => customerPasswordSchema(tv, { hasPassword }), [tv, hasPassword]);
  const formik = useFormik({
    initialValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    validationSchema: schema,
    onSubmit: async ({ currentPassword, newPassword }, helpers) => {
      try {
        await setPassword({ newPassword, ...(hasPassword && { currentPassword }) }).unwrap();
        onDone();
      } catch (err) {
        if (isApiError(err) && err.code === ErrorCode.INVALID_CREDENTIALS) {
          helpers.setFieldError('currentPassword', t('wrongCurrent'));
        }
      }
    },
  });
  return (
    <form onSubmit={formik.handleSubmit} noValidate className={formStyles.form}>
      <p className={formStyles.lead}>{t('lead')}</p>
      <ErrorNotice error={error} hide={[ErrorCode.INVALID_CREDENTIALS]} />
      {hasPassword ? (
        <TextField
          formik={formik}
          name="currentPassword"
          label={t('current')}
          type="password"
          autoComplete="current-password"
          dir="ltr"
          required
        />
      ) : null}
      <TextField
        formik={formik}
        name="newPassword"
        label={tp('new')}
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
      <ClayButton type="submit" disabled={formik.isSubmitting}>
        {t('submit')}
      </ClayButton>
    </form>
  );
}
