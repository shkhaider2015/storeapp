'use client';

import { Province, ShippingLimits } from '@storeapp/shared';
import { App, Button, Drawer, Select, Space, Switch } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { BilingualField } from '@/components/admin/bilingual-field';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import {
  type AdminCity,
  type ShippingZone,
  useCreateCityMutation,
  useUpdateCityMutation,
} from '@/features/shipping/shipping-api';
import { serverFieldErrors } from '@/forms/server-errors';
import { type CityFormValues, citySchema } from '@/forms/shipping';
import { isApiError } from '@/lib/api/api-error';
import styles from './shipping.module.scss';

const FIELDS = ['nameEn', 'nameUr', 'province', 'shippingZoneId', 'aliases'] as const;

interface Props {
  city: AdminCity | null;
  zones: readonly ShippingZone[];
}

/** Create (city = null) or edit a city. */
export function CityDrawer({
  open,
  onClose,
  ...props
}: Props & { open: boolean; onClose: () => void }) {
  const t = useTranslations('admin.shipping.cities.form');
  return (
    <Drawer
      open={open}
      onClose={onClose}
      destroyOnHidden
      size={560}
      title={props.city ? t('editTitle') : t('createTitle')}
    >
      {open ? <CityForm {...props} onDone={onClose} /> : null}
    </Drawer>
  );
}

function CityForm({ city, zones, onDone }: Props & { onDone: () => void }) {
  const t = useTranslations('admin.shipping.cities.form');
  const tCities = useTranslations('admin.shipping.cities');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [create, createState] = useCreateCityMutation();
  const [update, updateState] = useUpdateCityMutation();
  const schema = useMemo(() => citySchema(tv), [tv]);

  const formik = useFormik<CityFormValues>({
    initialValues: {
      nameEn: city?.nameEn ?? '',
      nameUr: city?.nameUr ?? '',
      province: city?.province ?? '',
      shippingZoneId: city?.shippingZone?.id ?? null,
      isActive: city?.isActive ?? true,
      aliases: city?.aliases ?? [],
    },
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const values = schema.cast(raw);
      const request = city
        ? update({ id: city.id, version: city.version, ...values })
        : create(values);
      try {
        await request.unwrap();
        void message.success(city ? t('saved') : t('created'));
        onDone();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<CityFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  return (
    <FormikForm formik={formik}>
      <ApiErrorAlert error={createState.error ?? updateState.error} className={styles.alert} />
      <BilingualField formik={formik} name="name" label={t('name')} required />
      <div className={styles.pair}>
        <FormField formik={formik} name="province" label={t('province')} required>
          {(control) => (
            <Select<Province>
              {...control}
              value={formik.values.province || undefined}
              onChange={(value) => void formik.setFieldValue('province', value)}
              options={Object.values(Province).map((value) => ({
                value,
                label: tCities(`province.${value}`),
              }))}
            />
          )}
        </FormField>
        <FormField formik={formik} name="shippingZoneId" label={t('zone')} extra={t('zoneHint')}>
          {(control) => (
            <Select<string | null>
              {...control}
              allowClear
              value={formik.values.shippingZoneId}
              onChange={(value) => void formik.setFieldValue('shippingZoneId', value ?? null)}
              options={zones.map((z) => ({ value: z.id, label: z.name }))}
            />
          )}
        </FormField>
      </div>
      <FormField formik={formik} name="aliases" label={t('aliases')} extra={t('aliasesHint')}>
        {(control) => (
          <Select<string[]>
            {...control}
            mode="tags"
            open={false}
            suffixIcon={null}
            maxCount={ShippingLimits.CITY_ALIASES_MAX}
            tokenSeparators={[',', '،']}
            value={formik.values.aliases}
            onChange={(value) => void formik.setFieldValue('aliases', value)}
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
          {city ? t('save') : t('create')}
        </Button>
        <Button onClick={onDone}>{t('cancel')}</Button>
      </Space>
    </FormikForm>
  );
}
