'use client';

import { type Locale } from '@storeapp/shared';
import { Button, Input, Typography } from 'antd';
import { useFormik } from 'formik';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { authApi, useLoginMutation } from '@/features/auth/auth-api';
import { sessionStarted } from '@/features/auth/auth-slice';
import { type LoginValues, loginSchema } from '@/forms/auth';
import { Link } from '@/i18n/navigation';
import { safeAdminNext } from '@/lib/admin-paths';
import { baseApi } from '@/lib/api/base-api';
import { useAppDispatch } from '@/store/hooks';
import styles from '@/components/admin/auth-forms.module.scss';

export function LoginForm() {
  const t = useTranslations('admin.login');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const search = useSearchParams();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [login, { error }] = useLoginMutation();
  const schema = useMemo(() => loginSchema(tv), [tv]);

  const formik = useFormik<LoginValues>({
    initialValues: { email: '', password: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const result = await login(schema.cast(values))
        .unwrap()
        .catch(() => null);
      if (!result) return;
      // Nothing cached from an earlier session survives a new sign-in.
      dispatch(baseApi.util.resetApiState());
      dispatch(sessionStarted());
      dispatch(authApi.util.upsertQueryData('me', undefined, result.user));
      router.replace(safeAdminNext(locale, search.get('next')));
    },
  });

  return (
    <>
      <Typography.Title level={3}>{t('title')}</Typography.Title>
      <ApiErrorAlert error={error} className={styles.alert} />
      <FormikForm formik={formik}>
        <FormField formik={formik} name="email" label={t('email')} required>
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('email')}
              type="email"
              autoComplete="username"
              inputMode="email"
              dir="ltr"
            />
          )}
        </FormField>
        <FormField formik={formik} name="password" label={t('password')} required>
          {(control) => (
            <Input.Password
              {...control}
              {...formik.getFieldProps('password')}
              autoComplete="current-password"
              dir="ltr"
            />
          )}
        </FormField>
        <Button type="primary" htmlType="submit" block loading={formik.isSubmitting}>
          {t('submit')}
        </Button>
      </FormikForm>
      <div className={styles.links}>
        <Link href="/admin/forgot-password">{t('forgotPassword')}</Link>
      </div>
    </>
  );
}
