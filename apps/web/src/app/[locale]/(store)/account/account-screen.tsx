'use client';

import { type Locale, LOCALES } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ClayButton, ClayCard } from '@/components/clay';
import { ErrorNotice } from '@/components/store/error-notice';
import { SelectField, TextField } from '@/components/store/form-fields';
import { Notice } from '@/components/store/notice';
import styles from '@/components/store/store-form.module.scss';
import {
  type CustomerProfile,
  useCustomerProfileQuery,
  useUpdateProfileMutation,
} from '@/features/account/account-api';
import { profileSchema } from '@/forms/customer';
import { SignInMethods } from './sign-in-methods';

/** Name, language and ways to sign in. */
export function AccountScreen() {
  const { data: customer } = useCustomerProfileQuery();
  if (!customer) return null; // AccountShell shows that it is loading
  return (
    <>
      <ProfileForm customer={customer} />
      <SignInMethods customer={customer} />
    </>
  );
}

function ProfileForm({ customer }: { customer: CustomerProfile }) {
  const t = useTranslations('store.account.profile');
  const tLocale = useTranslations('common.locale.name');
  const tv = useTranslations('validation');
  const [update, { error, isSuccess }] = useUpdateProfileMutation();
  const schema = useMemo(() => profileSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: {
      fullName: customer.fullName ?? '',
      preferredLocale: customer.preferredLocale as string,
    },
    validationSchema: schema,
    enableReinitialize: true,
    onSubmit: async (values) => {
      const { fullName, preferredLocale } = schema.cast(values);
      await update({ fullName, preferredLocale: preferredLocale as Locale });
    },
  });
  return (
    <ClayCard as="section" className={styles.card}>
      <h1 className={styles.title}>{t('title')}</h1>
      <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
        <ErrorNotice error={error} />
        {isSuccess && !formik.dirty ? <Notice tone="success">{t('saved')}</Notice> : null}
        <div className={styles.columns}>
          <TextField
            formik={formik}
            name="fullName"
            label={t('fullName')}
            autoComplete="name"
            required
          />
          <SelectField
            formik={formik}
            name="preferredLocale"
            label={t('language')}
            hint={t('languageHint')}
          >
            {LOCALES.map((locale) => (
              <option key={locale} value={locale}>
                {tLocale(locale)}
              </option>
            ))}
          </SelectField>
        </div>
        <div className={styles.actions}>
          <ClayButton type="submit" disabled={formik.isSubmitting}>
            {t('save')}
          </ClayButton>
        </div>
      </form>
    </ClayCard>
  );
}
