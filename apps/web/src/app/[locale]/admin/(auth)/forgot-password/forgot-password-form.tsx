'use client';

import { StaffAuthRules } from '@storeapp/shared';
import { Button, Input, Result, Typography } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { useForgotPasswordMutation } from '@/features/auth/auth-api';
import { forgotPasswordSchema } from '@/forms/auth';
import { Link } from '@/i18n/navigation';
import styles from '@/components/admin/auth-forms.module.scss';

export function ForgotPasswordForm() {
  const t = useTranslations('admin.forgotPassword');
  const tv = useTranslations('validation');
  const [forgotPassword, { error, isSuccess }] = useForgotPasswordMutation();
  const schema = useMemo(() => forgotPasswordSchema(tv), [tv]);

  const formik = useFormik({
    initialValues: { email: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      await forgotPassword(schema.cast(values))
        .unwrap()
        .catch(() => undefined);
    },
  });

  if (isSuccess) {
    // Same answer whether or not the address has an account (no account discovery).
    return (
      <Result
        status="success"
        title={t('sentTitle')}
        subTitle={t('sentDescription', { minutes: StaffAuthRules.PASSWORD_RESET_LINK_MINUTES })}
        extra={<Link href="/admin/login">{t('backToSignIn')}</Link>}
      />
    );
  }

  return (
    <>
      <Typography.Title level={3}>{t('title')}</Typography.Title>
      <Typography.Paragraph type="secondary">{t('description')}</Typography.Paragraph>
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
        <Button type="primary" htmlType="submit" block loading={formik.isSubmitting}>
          {t('submit')}
        </Button>
      </FormikForm>
      <div className={styles.links}>
        <Link href="/admin/login">{t('backToSignIn')}</Link>
      </div>
    </>
  );
}
