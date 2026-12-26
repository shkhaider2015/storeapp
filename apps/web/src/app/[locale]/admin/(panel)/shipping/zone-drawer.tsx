'use client';

import { type Locale, paisaToRupeeInput, parseRupeeInput, ShippingLimits } from '@storeapp/shared';
import { App, Button, Drawer, Input, Select, Space, Switch } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { MoneyField } from '@/components/admin/number-fields';
import { localName } from '@/features/catalog/localized';
import {
  type ShippingZone,
  useCityOptionsQuery,
  useCreateShippingZoneMutation,
  useUpdateShippingZoneMutation,
} from '@/features/shipping/shipping-api';
import { serverFieldErrors } from '@/forms/server-errors';
import { type ZoneFormValues, zoneSchema } from '@/forms/shipping';
import { isApiError } from '@/lib/api/api-error';
import styles from './shipping.module.scss';

const FIELDS = ['name', 'fee', 'freeShippingThreshold', 'cityIds'] as const;

interface Props {
  zone: ShippingZone | null;
  /** All of them, to say which zone a city would leave. */
  zones: readonly ShippingZone[];
}

/** Create (zone = null) or edit a shipping zone. */
export function ZoneDrawer({
  open,
  onClose,
  ...props
}: Props & { open: boolean; onClose: () => void }) {
  const t = useTranslations('admin.shipping.zones.form');
  return (
    <Drawer
      open={open}
      onClose={onClose}
      destroyOnHidden
      size={560}
      title={props.zone ? t('editTitle') : t('createTitle')}
    >
      {open ? <ZoneForm {...props} onDone={onClose} /> : null}
    </Drawer>
  );
}

function ZoneForm({ zone, zones, onDone }: Props & { onDone: () => void }) {
  const t = useTranslations('admin.shipping.zones.form');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const { data: cities, isFetching } = useCityOptionsQuery();
  const [create, createState] = useCreateShippingZoneMutation();
  const [update, updateState] = useUpdateShippingZoneMutation();
  const schema = useMemo(() => zoneSchema(tv), [tv]);

  const formik = useFormik<ZoneFormValues>({
    initialValues: {
      name: zone?.name ?? '',
      fee: zone ? paisaToRupeeInput(zone.fee) : '',
      freeShippingThreshold:
        zone && zone.freeShippingThreshold !== null
          ? paisaToRupeeInput(zone.freeShippingThreshold)
          : '',
      isActive: zone?.isActive ?? true,
      cityIds: zone?.cities.map((c) => c.id) ?? [],
    },
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const { fee, freeShippingThreshold: threshold, ...values } = schema.cast(raw);
      const body = {
        ...values,
        fee: parseRupeeInput(fee ?? '') ?? 0,
        freeShippingThreshold: threshold ? parseRupeeInput(threshold) : null,
      };
      const request = zone ? update({ id: zone.id, version: zone.version, ...body }) : create(body);
      try {
        await request.unwrap();
        void message.success(zone ? t('saved') : t('created'));
        onDone();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<ZoneFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  const options = useMemo(() => {
    const zoneOf = new Map(
      zones.filter((z) => z.id !== zone?.id).flatMap((z) => z.cities.map((c) => [c.id, z.name])),
    );
    // Inactive cities are not in the store's list; those of this zone stay choosable.
    const known = new Map([...(zone?.cities ?? []), ...(cities ?? [])].map((c) => [c.id, c]));
    return [...known.values()].map((city) => {
      const name = localName(city, locale);
      const other = zoneOf.get(city.id);
      return {
        value: city.id,
        label: other ? t('cityInZone', { city: name, zone: other }) : name,
        // Either language finds it.
        search: `${city.nameEn} ${city.nameUr}`.toLowerCase(),
      };
    });
  }, [cities, zone, zones, locale, t]);

  return (
    <FormikForm formik={formik}>
      <ApiErrorAlert error={createState.error ?? updateState.error} className={styles.alert} />
      <FormField formik={formik} name="name" label={t('name')} extra={t('nameHint')} required>
        {(control) => (
          <Input
            {...control}
            {...formik.getFieldProps('name')}
            dir="auto"
            autoComplete="off"
            maxLength={ShippingLimits.ZONE_NAME_MAX}
          />
        )}
      </FormField>
      <div className={styles.pair}>
        <MoneyField formik={formik} name="fee" label={t('fee')} extra={t('feeHint')} required />
        <MoneyField
          formik={formik}
          name="freeShippingThreshold"
          label={t('threshold')}
          extra={t('thresholdHint')}
        />
      </div>
      <FormField formik={formik} name="cityIds" label={t('cities')} extra={t('citiesHint')}>
        {(control) => (
          <Select<string[]>
            {...control}
            mode="multiple"
            loading={isFetching}
            value={formik.values.cityIds}
            onChange={(ids) => void formik.setFieldValue('cityIds', ids)}
            options={options}
            showSearch={{
              filterOption: (text, option) =>
                Boolean(option?.search.includes(text.trim().toLowerCase())),
            }}
          />
        )}
      </FormField>
      <FormField formik={formik} name="isActive" label={t('isActive')} extra={t('isActiveHint')}>
        {({ id }) => (
          <Switch
            id={id}
            checked={formik.values.isActive}
            onChange={(checked) => void formik.setFieldValue('isActive', checked)}
          />
        )}
      </FormField>
      <Space>
        <Button type="primary" htmlType="submit" loading={formik.isSubmitting}>
          {zone ? t('save') : t('create')}
        </Button>
        <Button onClick={onDone}>{t('cancel')}</Button>
      </Space>
    </FormikForm>
  );
}
