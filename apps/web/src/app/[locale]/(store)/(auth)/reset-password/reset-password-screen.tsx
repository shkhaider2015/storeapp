'use client';

import { CustomerAuthRules, ErrorCode, Limits } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ClayButton, ClayButtonLink } from '@/components/clay';
import { ErrorNotice } from '@/components/store/error-notice';
import { TextField } from '@/components/store/form-fields';
import { Notice } from '@/components/store/notice';
import { PasswordChanged } from '@/components/store/password-changed';
import styles from '@/components/store/store-form.module.scss';
import { useResetWithLinkMutation } from '@/features/account/account-api';
import { setPasswordSchema, type SetPasswordValues } from '@/forms/auth';
import { isApiError } from '@/lib/api/api-error';
import { useLinkToken } from '@/lib/use-link-token';

/** Choose a new password with the emailed link. */
export function ResetPasswordScreen() {
  const t = useTranslations('store.auth.reset');
  const tp = useTranslations('store.auth.password');
  const tv = useTranslations('validation');
  const token = useLinkToken();
  const [reset, { error, isSuccess }] = useResetWithLinkMutation();
  const schema = useMemo(() => setPasswordSchema(tv), [tv]);
  const formik = useFormik<SetPasswordValues>({
    initialValues: { password: '', confirmPassword: '' },
    validationSchema: schema,
    onSubmit: async ({ password }) => {
      if (token) await reset({ token, password });
    },
  });

  if (isSuccess) return <PasswordChanged />;
  const invalid = token === null || (isApiError(error) && error.code === ErrorCode.LINK_INVALID);
  if (invalid) {
    return (
      <>
        <h1 className={styles.title}>{t('invalidTitle')}</h1>
        <Notice tone="error">
          {t('invalidDescription', { minutes: CustomerAuthRules.PASSWORD_RESET_LINK_MINUTES })}
        </Notice>
        <ClayButtonLink href="/forgot-password" block>
          {t('requestNew')}
        </ClayButtonLink>
      </>
    );
  }
  return (
    <>
      <h1 className={styles.title}>{t('title')}</h1>
      <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
        <ErrorNotice error={error} />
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
        <ClayButton type="submit" variant="accent" block disabled={formik.isSubmitting || !token}>
          {t('submit')}
        </ClayButton>
      </form>
    </>
  );
}
