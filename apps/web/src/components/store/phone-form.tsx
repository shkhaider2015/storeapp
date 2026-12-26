'use client';

import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ClayButton } from '@/components/clay';
import { phoneSchema } from '@/forms/customer';
import { ErrorNotice } from './error-notice';
import { TextField } from './form-fields';
import styles from './store-form.module.scss';

/** Asks for the mobile number to text a code to. */
export function PhoneForm({
  initialPhone = '',
  onSubmit,
}: {
  initialPhone?: string;
  /** Sends the code; rejects with an ApiError. */
  onSubmit: (phone: string) => Promise<void>;
}) {
  const t = useTranslations('store.auth.phone');
  const tv = useTranslations('validation');
  const [error, setError] = useState<unknown>(null);
  const schema = useMemo(() => phoneSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { phone: initialPhone },
    validationSchema: schema,
    onSubmit: async ({ phone }) => {
      setError(null);
      await onSubmit(phone.trim()).catch(setError);
    },
  });
  return (
    <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
      <ErrorNotice error={error} />
      <TextField
        formik={formik}
        name="phone"
        label={t('label')}
        hint={t('hint')}
        type="tel"
        autoComplete="tel"
        dir="ltr"
        required
      />
      <ClayButton type="submit" variant="accent" block disabled={formik.isSubmitting}>
        {t('submit')}
      </ClayButton>
    </form>
  );
}
