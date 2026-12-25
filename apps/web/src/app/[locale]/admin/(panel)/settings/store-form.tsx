'use client';

import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { type Locale, LOCALES, SettingsLimits } from '@storeapp/shared';
import { App, Button, Card, Input, InputNumber, Select } from 'antd';
import { FieldArray, type FormikProps, FormikProvider, useFormik } from 'formik';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { refreshPublicSettings } from '@/features/settings/refresh-public-settings';
import {
  type AdminSettings,
  useUpdateStoreSettingsMutation,
} from '@/features/settings/settings-api';
import { serverFieldErrors } from '@/forms/server-errors';
import { type StoreFormValues, storeSchema } from '@/forms/settings';
import { isApiError } from '@/lib/api/api-error';
import styles from './settings.module.scss';

const FIELDS = [
  'brandNameEn',
  'brandNameUr',
  'defaultLocale',
  'contactEmail',
  'contactPhoneE164',
  'whatsappE164',
  'addressEn',
  'addressUr',
  'orderNumberPrefix',
  'onlinePaymentWindowMinutes',
  'checkoutReservationMinutes',
  'ga4MeasurementId',
  'metaPixelId',
  'socialLinks',
] as const;

function initialValues(s: AdminSettings): StoreFormValues {
  return {
    brandNameEn: s.brandNameEn ?? '',
    brandNameUr: s.brandNameUr ?? '',
    defaultLocale: s.defaultLocale ?? 'en',
    contactEmail: s.contactEmail ?? '',
    contactPhoneE164: s.contactPhoneE164 ?? '',
    whatsappE164: s.whatsappE164 ?? '',
    addressEn: s.addressEn ?? '',
    addressUr: s.addressUr ?? '',
    orderNumberPrefix: s.orderNumberPrefix ?? '',
    onlinePaymentWindowMinutes: s.onlinePaymentWindowMinutes ?? SettingsLimits.TIMER_MINUTES_MIN,
    checkoutReservationMinutes: s.checkoutReservationMinutes ?? SettingsLimits.TIMER_MINUTES_MIN,
    ga4MeasurementId: s.ga4MeasurementId ?? '',
    metaPixelId: s.metaPixelId ?? '',
    socialLinks: Object.entries(s.socialLinks ?? {}).map(([network, url]) => ({ network, url })),
  };
}

/** Brand, contact details, order numbers, timers and analytics IDs (SUPER_ADMIN). */
export function StoreForm({ settings }: { settings: AdminSettings }) {
  const t = useTranslations('admin.settings.store');
  const tLocale = useTranslations('common.locale.name');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const router = useRouter();
  const [update, { error }] = useUpdateStoreSettingsMutation();
  const schema = useMemo(() => storeSchema(tv), [tv]);

  const formik = useFormik<StoreFormValues>({
    initialValues: initialValues(settings),
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const v = schema.cast(raw);
      try {
        const result = await update({
          version: settings.version,
          brandNameEn: v.brandNameEn,
          brandNameUr: v.brandNameUr,
          defaultLocale: v.defaultLocale as Locale,
          contactEmail: v.contactEmail || null,
          contactPhoneE164: v.contactPhoneE164 || null,
          whatsappE164: v.whatsappE164 || null,
          addressEn: v.addressEn ?? null,
          addressUr: v.addressUr ?? null,
          orderNumberPrefix: v.orderNumberPrefix,
          onlinePaymentWindowMinutes: v.onlinePaymentWindowMinutes,
          checkoutReservationMinutes: v.checkoutReservationMinutes,
          ga4MeasurementId: v.ga4MeasurementId || null,
          metaPixelId: v.metaPixelId || null,
          socialLinks: Object.fromEntries(v.socialLinks.map((row) => [row.network, row.url])),
        }).unwrap();
        helpers.resetForm({ values: initialValues(result.settings) });
        void message.success(t('saved'));
        // The brand name is part of every page: drop the cached copy and re-render.
        if (await refreshPublicSettings()) router.refresh();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<StoreFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  const text = (
    name: (typeof FIELDS)[number],
    label: string,
    opts: { required?: boolean; ltr?: boolean; rtl?: boolean; extra?: string } = {},
  ) => (
    <FormField
      formik={formik}
      name={name}
      label={label}
      required={opts.required}
      extra={opts.extra}
    >
      {(control) => (
        <Input
          {...control}
          {...formik.getFieldProps(name)}
          value={(formik.values[name] as string | null | undefined) ?? ''}
          dir={opts.ltr ? 'ltr' : opts.rtl ? 'rtl' : undefined}
          lang={opts.rtl ? 'ur' : undefined}
        />
      )}
    </FormField>
  );

  return (
    <FormikForm formik={formik} className={styles.form}>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Card title={t('brand')}>
        <div className={styles.pair}>
          {text('brandNameEn', t('brandNameEn'), { required: true })}
          {text('brandNameUr', t('brandNameUr'), { required: true, rtl: true })}
        </div>
        <FormField formik={formik} name="defaultLocale" label={t('defaultLocale')} required>
          {(control) => (
            <Select<string>
              {...control}
              value={formik.values.defaultLocale}
              onChange={(value) => void formik.setFieldValue('defaultLocale', value)}
              options={LOCALES.map((locale) => ({ value: locale, label: tLocale(locale) }))}
            />
          )}
        </FormField>
      </Card>
      <Card title={t('contact')}>
        <div className={styles.triple}>
          {text('contactEmail', t('contactEmail'), { ltr: true })}
          {text('contactPhoneE164', t('contactPhone'), { ltr: true, extra: t('phoneHint') })}
          {text('whatsappE164', t('whatsapp'), { ltr: true, extra: t('phoneHint') })}
        </div>
        <div className={styles.pair}>
          {text('addressEn', t('addressEn'))}
          {text('addressUr', t('addressUr'), { rtl: true })}
        </div>
        <SocialLinks formik={formik} />
      </Card>
      <Card title={t('orders')}>
        <div className={styles.triple}>
          {text('orderNumberPrefix', t('orderNumberPrefix'), {
            required: true,
            ltr: true,
            extra: t('orderNumberPrefixHint'),
          })}
          <Minutes
            formik={formik}
            name="onlinePaymentWindowMinutes"
            label={t('onlinePaymentWindowMinutes')}
          />
          <Minutes
            formik={formik}
            name="checkoutReservationMinutes"
            label={t('checkoutReservationMinutes')}
          />
        </div>
      </Card>
      <Card title={t('analytics')}>
        <p>{t('analyticsDescription')}</p>
        <div className={styles.pair}>
          {text('ga4MeasurementId', t('ga4MeasurementId'), { ltr: true })}
          {text('metaPixelId', t('metaPixelId'), { ltr: true })}
        </div>
      </Card>
      <div className={styles.actions}>
        <Button
          type="primary"
          htmlType="submit"
          loading={formik.isSubmitting}
          disabled={!formik.dirty}
        >
          {t('save')}
        </Button>
      </div>
    </FormikForm>
  );
}

function Minutes({
  formik,
  name,
  label,
}: {
  formik: FormikProps<StoreFormValues>;
  name: 'onlinePaymentWindowMinutes' | 'checkoutReservationMinutes';
  label: string;
}) {
  return (
    <FormField formik={formik} name={name} label={label} required>
      {(control) => (
        <InputNumber<number>
          {...control}
          className={styles.fullWidth}
          value={formik.values[name]}
          precision={0}
          min={SettingsLimits.TIMER_MINUTES_MIN}
          max={SettingsLimits.TIMER_MINUTES_MAX}
          onChange={(next) => void formik.setFieldValue(name, next)}
          onBlur={() => void formik.setFieldTouched(name)}
        />
      )}
    </FormField>
  );
}

function SocialLinks({ formik }: { formik: FormikProps<StoreFormValues> }) {
  const t = useTranslations('admin.settings.store');
  const listError =
    typeof formik.errors.socialLinks === 'string' && formik.submitCount > 0
      ? formik.errors.socialLinks
      : undefined;
  return (
    <FormikProvider value={formik}>
      <FieldArray name="socialLinks">
        {(helpers) => (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t('socialLinks')}</legend>
            {formik.values.socialLinks.map((_, index) => (
              <div key={index} className={styles.socialRow}>
                <FormField
                  formik={formik}
                  name={`socialLinks.${index}.network`}
                  label={t('network')}
                >
                  {(control) => (
                    <Input
                      {...control}
                      {...formik.getFieldProps(`socialLinks.${index}.network`)}
                      dir="ltr"
                      placeholder={t('networkPlaceholder')}
                    />
                  )}
                </FormField>
                <FormField formik={formik} name={`socialLinks.${index}.url`} label={t('url')}>
                  {(control) => (
                    <Input
                      {...control}
                      {...formik.getFieldProps(`socialLinks.${index}.url`)}
                      dir="ltr"
                      type="url"
                    />
                  )}
                </FormField>
                <Button
                  aria-label={t('removeLink')}
                  icon={<DeleteOutlined />}
                  className={styles.removeButton}
                  onClick={() => helpers.remove(index)}
                />
              </div>
            ))}
            {listError ? (
              <p role="alert" className={styles.listError}>
                {listError}
              </p>
            ) : null}
            {formik.values.socialLinks.length < SettingsLimits.SOCIAL_LINKS_MAX ? (
              <Button
                icon={<PlusOutlined />}
                onClick={() => helpers.push({ network: '', url: '' })}
              >
                {t('addLink')}
              </Button>
            ) : null}
          </fieldset>
        )}
      </FieldArray>
    </FormikProvider>
  );
}
