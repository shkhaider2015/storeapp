'use client';

import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ClayButton } from '@/components/clay';
import { ErrorNotice } from '@/components/store/error-notice';
import { CheckboxField, TextField } from '@/components/store/form-fields';
import { PlaceFields } from '@/components/store/place-fields';
import styles from '@/components/store/store-form.module.scss';
import {
  type Address,
  useAddAddressMutation,
  useUpdateAddressMutation,
} from '@/features/account/account-api';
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
  const [add, adding] = useAddAddressMutation();
  const [update, updating] = useUpdateAddressMutation();
  const schema = useMemo(() => addressSchema(tv), [tv]);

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
      <ErrorNotice error={adding.error ?? updating.error} />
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
      </div>
      <PlaceFields formik={formik} />
      <div className={styles.columns}>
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
