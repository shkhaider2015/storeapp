'use client';

import { ErrorCode, Limits, OtpRules } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { ClayButton } from '@/components/clay';
import { useErrorText } from '@/components/common/use-error-text';
import { retryAfterSeconds } from '@/features/account/retry-after';
import { codeSchema } from '@/forms/customer';
import { isApiError } from '@/lib/api/api-error';
import { ErrorNotice } from './error-notice';
import { TextField } from './form-fields';
import styles from './store-form.module.scss';

const CODE_ERRORS = [ErrorCode.OTP_INVALID, ErrorCode.OTP_ATTEMPTS_EXCEEDED] as const;

/** Whole seconds left until `until` (ms), counting down once a second. */
function useSecondsLeft(until: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/**
 * Enter the code we texted, ask for another one after a minute, or go back to correct the
 * number. With `withPassword` it also takes a new password (password reset).
 */
export function CodeForm({
  phone,
  withPassword = false,
  submitLabel,
  onSubmit,
  onResend,
  onChangePhone,
}: {
  /** As the customer typed it. */
  phone: string;
  withPassword?: boolean;
  submitLabel: ReactNode;
  /** Rejects with an ApiError. */
  onSubmit: (values: { code: string; password: string }) => Promise<void>;
  onResend: () => Promise<void>;
  onChangePhone: () => void;
}) {
  const t = useTranslations('store.auth.code');
  const tp = useTranslations('store.auth.password');
  const tv = useTranslations('validation');
  const errorText = useErrorText();
  const [error, setError] = useState<unknown>(null);
  const [resendAt, setResendAt] = useState(() => Date.now() + OtpRules.RESEND_SECONDS * 1000);
  const [resending, setResending] = useState(false);
  const wait = useSecondsLeft(resendAt);
  const schema = useMemo(() => codeSchema(tv, { withPassword }), [tv, withPassword]);

  const formik = useFormik({
    initialValues: { code: '', password: '', confirmPassword: '' },
    validationSchema: schema,
    onSubmit: async (values, helpers) => {
      setError(null);
      try {
        await onSubmit({ code: values.code.trim(), password: values.password });
      } catch (err) {
        if (isApiError(err) && (CODE_ERRORS as readonly string[]).includes(err.code)) {
          helpers.setFieldError('code', errorText(err));
        } else setError(err);
      }
    },
  });

  const resend = async () => {
    setError(null);
    setResending(true);
    try {
      await onResend();
      setResendAt(Date.now() + OtpRules.RESEND_SECONDS * 1000);
      await formik.setFieldValue('code', '', false);
    } catch (err) {
      setError(err);
      const seconds = retryAfterSeconds(err);
      if (seconds) setResendAt(Date.now() + seconds * 1000);
    } finally {
      setResending(false);
    }
  };

  return (
    <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
      <p className={styles.lead}>
        {t.rich('sentTo', {
          minutes: OtpRules.TTL_MINUTES,
          phone: () => <bdi dir="ltr">{phone}</bdi>,
        })}
      </p>
      <ErrorNotice error={error} />
      <TextField
        formik={formik}
        name="code"
        label={t('label')}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={OtpRules.LENGTH}
        dir="ltr"
        required
      />
      {withPassword ? (
        <>
          <TextField
            formik={formik}
            name="password"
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
        </>
      ) : null}
      <ClayButton type="submit" variant="accent" block disabled={formik.isSubmitting}>
        {submitLabel}
      </ClayButton>
      <div className={styles.links}>
        <button
          type="button"
          className={styles.linkButton}
          disabled={wait > 0 || resending}
          onClick={() => void resend()}
        >
          {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
        </button>
        <button type="button" className={styles.linkButton} onClick={onChangePhone}>
          {t('changePhone')}
        </button>
      </div>
    </form>
  );
}
