'use client';

import { type Locale } from '@storeapp/shared';
import { type FormikProps } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { useCitiesQuery } from '@/features/account/account-api';
import { localName } from '@/features/catalog/localized';
import { type PlaceValues } from '@/forms/customer';
import { ErrorNotice } from './error-notice';
import { SelectField, TextField } from './form-fields';
import styles from './store-form.module.scss';

/** City to postal code: the same for a saved address and at the checkout. */
export function PlaceFields<V extends PlaceValues>({ formik }: { formik: FormikProps<V> }) {
  const t = useTranslations('store.account.addresses.form');
  const locale = useLocale() as Locale;
  const { data: cities = [], error } = useCitiesQuery();
  const sorted = useMemo(
    () =>
      [...cities].sort((a, b) => localName(a, locale).localeCompare(localName(b, locale), locale)),
    [cities, locale],
  );
  return (
    <>
      <ErrorNotice error={error} />
      <div className={styles.columns}>
        <SelectField formik={formik} name="cityId" label={t('city')} required>
          <option value="">{t('chooseCity')}</option>
          {sorted.map((city) => (
            <option key={city.id} value={city.id}>
              {localName(city, locale)}
            </option>
          ))}
        </SelectField>
        <TextField
          formik={formik}
          name="area"
          label={t('area')}
          autoComplete="address-level3"
          dir="auto"
        />
      </div>
      <TextField
        formik={formik}
        name="addressLine1"
        label={t('addressLine1')}
        hint={t('addressLine1Hint')}
        autoComplete="address-line1"
        dir="auto"
        required
      />
      <TextField
        formik={formik}
        name="addressLine2"
        label={t('addressLine2')}
        autoComplete="address-line2"
        dir="auto"
      />
      <div className={styles.columns}>
        <TextField
          formik={formik}
          name="landmark"
          label={t('landmark')}
          hint={t('landmarkHint')}
          dir="auto"
        />
        <TextField
          formik={formik}
          name="postalCode"
          label={t('postalCode')}
          inputMode="numeric"
          autoComplete="postal-code"
          dir="ltr"
        />
      </div>
    </>
  );
}
