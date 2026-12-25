'use client';

import { ErrorCode, Limits, Patterns, StaffAuthRules } from '@storeapp/shared';
import { Button, Input, Result, Spin, Typography } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo, useSyncExternalStore } from 'react';
import { useAcceptInviteMutation, useResetPasswordMutation } from '@/features/auth/auth-api';
import { setPasswordSchema, type SetPasswordValues } from '@/forms/auth';
import { Link, useRouter } from '@/i18n/navigation';
import { isApiError } from '@/lib/api/api-error';
import { ApiErrorAlert } from './api-error-alert';
import styles from './auth-forms.module.scss';
import { FormField, FormikForm } from './formik-form';

/** The link token from `#token=…` (a fragment never reaches servers or Referer headers). */
function linkToken(hash: string): string | null {
  const token = new URLSearchParams(hash.slice(1)).get('token');
  return token && Patterns.LINK_TOKEN.test(token) ? token : null;
}

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/** Choose a password from an emailed link: password reset or staff invite. */
export function SetPasswordForm({ purpose }: { purpose: 'reset' | 'invite' }) {
  const tReset = useTranslations('admin.setPassword.reset');
  const tInvite = useTranslations('admin.setPassword.invite');
  const t = purpose === 'reset' ? tReset : tInvite;
  const tc = useTranslations('admin.setPassword');
  const tv = useTranslations('validation');
  const router = useRouter();
  const [resetPassword, resetState] = useResetPasswordMutation();
  const [acceptInvite, inviteState] = useAcceptInviteMutation();
  const { error, isSuccess } = purpose === 'reset' ? resetState : inviteState;
  // undefined on the server: the fragment only exists in the browser.
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => undefined,
  );
  const token = hash === undefined ? undefined : linkToken(hash);
  const schema = useMemo(() => setPasswordSchema(tv), [tv]);

  const formik = useFormik<SetPasswordValues>({
    initialValues: { password: '', confirmPassword: '' },
    validationSchema: schema,
    onSubmit: async ({ password }, helpers) => {
      if (!token) return;
      const run = purpose === 'reset' ? resetPassword : acceptInvite;
      await run({ token, password })
        .unwrap()
        .catch((err: unknown) => {
          if (isApiError(err) && err.code === ErrorCode.PASSWORD_REUSED) {
            helpers.setFieldError('password', tc('reused'));
          }
        });
    },
  });

  if (token === undefined) return <Spin className={styles.alert} />;

  const linkInvalid = isApiError(error) && error.code === ErrorCode.LINK_INVALID;
  if (!token || linkInvalid) {
    return (
      <Result
        status="warning"
        title={tc('invalidTitle')}
        subTitle={
          purpose === 'reset'
            ? tReset('invalidDescription', { minutes: StaffAuthRules.PASSWORD_RESET_LINK_MINUTES })
            : tInvite('invalidDescription', { hours: StaffAuthRules.INVITE_LINK_HOURS })
        }
        extra={
          purpose === 'reset' ? (
            <Link href="/admin/forgot-password">{tc('requestNew')}</Link>
          ) : (
            <Link href="/admin/login">{tc('signIn')}</Link>
          )
        }
      />
    );
  }

  if (isSuccess) {
    return (
      <Result
        status="success"
        title={t('doneTitle')}
        subTitle={t('doneDescription')}
        extra={
          <Button type="primary" onClick={() => router.push('/admin/login')}>
            {tc('signIn')}
          </Button>
        }
      />
    );
  }

  const reused = isApiError(error) && error.code === ErrorCode.PASSWORD_REUSED;
  return (
    <>
      <Typography.Title level={3}>{t('title')}</Typography.Title>
      <Typography.Paragraph type="secondary">
        {tc('rules', { min: Limits.PASSWORD_MIN })}
      </Typography.Paragraph>
      {reused ? null : <ApiErrorAlert error={error} className={styles.alert} />}
      <FormikForm formik={formik}>
        <FormField formik={formik} name="password" label={tc('password')} required>
          {(control) => (
            <Input.Password
              {...control}
              {...formik.getFieldProps('password')}
              autoComplete="new-password"
              dir="ltr"
            />
          )}
        </FormField>
        <FormField formik={formik} name="confirmPassword" label={tc('confirmPassword')} required>
          {(control) => (
            <Input.Password
              {...control}
              {...formik.getFieldProps('confirmPassword')}
              autoComplete="new-password"
              dir="ltr"
            />
          )}
        </FormField>
        <Button type="primary" htmlType="submit" block loading={formik.isSubmitting}>
          {t('submit')}
        </Button>
      </FormikForm>
    </>
  );
}
