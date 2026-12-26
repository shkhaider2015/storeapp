'use client';

import { type Locale } from '@storeapp/shared';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ClayButton } from '@/components/clay';
import { ErrorNotice } from '@/components/store/error-notice';
import { CheckboxField, SelectField, TextField } from '@/components/store/form-fields';
import styles from '@/components/store/store-form.module.scss';
import {
  type Address,
  useAddAddressMutation,
  useCitiesQuery,
  useUpdateAddressMutation,
} from '@/features/account/account-api';
import { localName } from '@/features/catalog/localized';
import { addressSchema, type AddressValues } from '@/forms/customer';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';

const FIELDS: (keyof AddressValues)[] = [
  'label',
  'fullName',
  'phoneE164',
  'cityId',
  'area',
  'addressLine1',
  'addressLine2',
  'landmark',
  'postalCode',
];

/** Add (address = null) or change a saved address. */
export function AddressForm({
  address,
  defaults,
  first,
  onDone,
}: {
  address: Address | null;
  /** Filled in for a new address. */
  defaults: { fullName: string; phoneE164: string };
  /** The first address is the default whatever they choose. */
  first: boolean;
  onDone: () => void;
}) {
  const t = useTranslations('store.account.addresses.form');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const { data: cities = [], error: citiesError } = useCitiesQuery();
  const [add, adding] = useAddAddressMutation();
  const [update, updating] = useUpdateAddressMutation();
  const schema = useMemo(() => addressSchema(tv), [tv]);
  const sorted = useMemo(
    () =>
      [...cities].sort((a, b) => localName(a, locale).localeCompare(localName(b, locale), locale)),
    [cities, locale],
  );

  const formik = useFormik<AddressValues>({
    initialValues: {
      label: address?.label ?? '',
      fullName: address?.fullName ?? defaults.fullName,
      phoneE164: address?.phoneE164 ?? defaults.phoneE164,
      cityId: address?.city.id ?? '',
      area: address?.area ?? '',
      addressLine1: address?.addressLine1 ?? '',
      addressLine2: address?.addressLine2 ?? '',
      landmark: address?.landmark ?? '',
      postalCode: address?.postalCode ?? '',
      isDefault: address?.isDefault ?? first,
    },
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const values = schema.cast(raw);
      const body = {
        ...values,
        label: values.label ?? null,
        area: values.area ?? null,
        addressLine2: values.addressLine2 ?? null,
        landmark: values.landmark ?? null,
        postalCode: values.postalCode || null,
      };
      try {
        await (address ? update({ id: address.id, body }) : add(body)).unwrap();
        onDone();
      } catch (err) {
        const mapped = isApiError(err) && serverFieldErrors<AddressValues>(err, tv, FIELDS);
        if (mapped) helpers.setErrors(mapped.errors);
      }
    },
  });

  return (
    <form onSubmit={formik.handleSubmit} noValidate className={styles.form}>
      <ErrorNotice error={adding.error ?? updating.error ?? citiesError} />
      <div className={styles.columns}>
        <TextField
          formik={formik}
          name="fullName"
          label={t('fullName')}
          autoComplete="name"
          required
        />
        <TextField
          formik={formik}
          name="phoneE164"
          label={t('phone')}
          type="tel"
          autoComplete="tel"
          dir="ltr"
          required
        />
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
        <TextField
          formik={formik}
          name="label"
          label={t('label')}
          hint={t('labelHint')}
          dir="auto"
        />
      </div>
      <CheckboxField
        formik={formik}
        name="isDefault"
        label={t('isDefault')}
        disabled={first || address?.isDefault}
      />
      <div className={styles.actions}>
        <ClayButton type="submit" variant="accent" disabled={formik.isSubmitting}>
          {t('save')}
        </ClayButton>
        <ClayButton variant="neutral" onClick={onDone}>
          {t('cancel')}
        </ClayButton>
      </div>
    </form>
  );
}
