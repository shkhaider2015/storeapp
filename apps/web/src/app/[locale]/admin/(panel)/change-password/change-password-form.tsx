'use client';

import { ErrorCode, Limits } from '@storeapp/shared';
import { Alert, App, Button, Card, Input } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import styles from '@/components/admin/auth-forms.module.scss';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { PageHeader } from '@/components/admin/page-header';
import { authApi, useChangePasswordMutation, useMeQuery } from '@/features/auth/auth-api';
import { type ChangePasswordValues, changePasswordSchema } from '@/forms/auth';
import { useRouter } from '@/i18n/navigation';
import { isApiError } from '@/lib/api/api-error';
import { useAppDispatch } from '@/store/hooks';

/** Change your own password; required first when an admin set a temporary one. */
export function ChangePasswordForm() {
  const t = useTranslations('admin.changePassword');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { data: me } = useMeQuery();
  const [changePassword, { error }] = useChangePasswordMutation();
  const schema = useMemo(() => changePasswordSchema(tv), [tv]);
  const required = Boolean(me?.passwordChangeRequired);

  const formik = useFormik<ChangePasswordValues>({
    initialValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    validationSchema: schema,
    onSubmit: async ({ currentPassword, newPassword }, helpers) => {
      const ok = await changePassword({ currentPassword, newPassword })
        .unwrap()
        .then(() => true)
        .catch((err: unknown) => {
          if (isApiError(err) && err.code === ErrorCode.INVALID_CREDENTIALS) {
            helpers.setFieldError('currentPassword', t('wrongCurrent'));
          } else if (isApiError(err) && err.code === ErrorCode.PASSWORD_REUSED) {
            helpers.setFieldError('newPassword', t('reused'));
          }
          return false;
        });
      if (!ok) return;
      helpers.resetForm();
      void message.success(t('changed'));
      if (!required) return;
      // Let the shell through at once; the refetch of `me` confirms it.
      dispatch(
        authApi.util.updateQueryData('me', undefined, (draft) => {
          draft.passwordChangeRequired = false;
        }),
      );
      router.replace('/admin');
    },
  });

  const fieldHandled =
    isApiError(error) &&
    (error.code === ErrorCode.INVALID_CREDENTIALS || error.code === ErrorCode.PASSWORD_REUSED);

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <Card className={styles.narrow}>
        {required ? (
          <Alert type="warning" showIcon title={t('required')} className={styles.alert} />
        ) : null}
        {fieldHandled ? null : <ApiErrorAlert error={error} className={styles.alert} />}
        <FormikForm formik={formik}>
          <FormField formik={formik} name="currentPassword" label={t('currentPassword')} required>
            {(control) => (
              <Input.Password
                {...control}
                {...formik.getFieldProps('currentPassword')}
                autoComplete="current-password"
                dir="ltr"
              />
            )}
          </FormField>
          <FormField
            formik={formik}
            name="newPassword"
            label={t('newPassword')}
            extra={t('rules', { min: Limits.PASSWORD_MIN })}
            required
          >
            {(control) => (
              <Input.Password
                {...control}
                {...formik.getFieldProps('newPassword')}
                autoComplete="new-password"
                dir="ltr"
              />
            )}
          </FormField>
          <FormField formik={formik} name="confirmPassword" label={t('confirmPassword')} required>
            {(control) => (
              <Input.Password
                {...control}
                {...formik.getFieldProps('confirmPassword')}
                autoComplete="new-password"
                dir="ltr"
              />
            )}
          </FormField>
          <Button type="primary" htmlType="submit" loading={formik.isSubmitting}>
            {t('submit')}
          </Button>
        </FormikForm>
      </Card>
    </>
  );
}
