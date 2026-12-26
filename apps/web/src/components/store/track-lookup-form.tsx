'use client';

import { ErrorCode } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ClayButton } from '@/components/clay';
import { useLookUpOrderMutation } from '@/features/orders/orders-api';
import { trackingPath } from '@/features/storefront/store-paths';
import { trackLookupSchema } from '@/forms/checkout';
import { useRouter } from '@/i18n/navigation';
import { ErrorNotice } from './error-notice';
import { TextField } from './form-fields';
import styles from './store-form.module.scss';

/** Finds the tracking page of an order by its number and the phone it was placed with. */
export function TrackLookupForm() {
  const t = useTranslations('store.track.lookup');
  const tv = useTranslations('validation');
  const router = useRouter();
  const [lookUp, { error }] = useLookUpOrderMutation();
  const schema = useMemo(() => trackLookupSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { orderNumber: '', phone: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const found = await lookUp(schema.cast(values))
        .unwrap()
        .catch(() => null);
      if (found) router.push(trackingPath(found.token));
    },
  });
  return (
    <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
      <ErrorNotice
        error={error}
        texts={{
          [ErrorCode.NOT_FOUND]: t('notFound'),
          [ErrorCode.RATE_LIMITED]: t('tooMany'),
        }}
      />
      <TextField
        formik={formik}
        name="orderNumber"
        label={t('orderNumber')}
        hint={t('orderNumberHint')}
        autoComplete="off"
        autoCapitalize="characters"
        dir="ltr"
        required
      />
      <TextField
        formik={formik}
        name="phone"
        label={t('phone')}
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
