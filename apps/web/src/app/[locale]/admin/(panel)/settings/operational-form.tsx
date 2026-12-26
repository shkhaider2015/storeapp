'use client';

import {
  type OperationalSettingField,
  paisaToRupeeInput,
  parseRupeeInput,
  SLA_ORDER_STATUSES,
  type SlaOrderStatus,
} from '@storeapp/shared';
import { App, Button, Card, Switch } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { type ReactNode, useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { MoneyField, NumberField } from '@/components/admin/number-fields';
import {
  type AdminSettings,
  useUpdateOperationalSettingsMutation,
} from '@/features/settings/settings-api';
import { serverFieldErrors } from '@/forms/server-errors';
import { type OperationalFormValues, operationalSchema } from '@/forms/settings';
import { isApiError } from '@/lib/api/api-error';
import styles from './settings.module.scss';

type UpdateBody = Parameters<ReturnType<typeof useUpdateOperationalSettingsMutation>[0]>[0];

const rupeesOrEmpty = (paisa: number | null | undefined) =>
  paisa === null || paisa === undefined ? '' : paisaToRupeeInput(paisa);

function initialValues(s: AdminSettings): OperationalFormValues {
  const sla = s.stageSlaMinutes ?? {};
  return {
    defaultShippingFee: rupeesOrEmpty(s.defaultShippingFee),
    freeShippingThreshold: rupeesOrEmpty(s.freeShippingThreshold),
    maxDeliveryAttempts: s.maxDeliveryAttempts ?? 1,
    codEnabled: s.codEnabled ?? false,
    codFee: rupeesOrEmpty(s.codFee),
    codMaxOrderValue: rupeesOrEmpty(s.codMaxOrderValue),
    codReviewOrderValue: rupeesOrEmpty(s.codReviewOrderValue),
    codAutoCancelHours: s.codAutoCancelHours ?? 1,
    returnWindowDays: s.returnWindowDays ?? 0,
    lowStockDefault: s.lowStockDefault ?? 0,
    stageSlaMinutes: Object.fromEntries(
      SLA_ORDER_STATUSES.map((status) => [status, sla[status] ?? null]),
    ) as Record<SlaOrderStatus, number | null>,
  };
}

/** Only the fields the user may edit are sent (anything else is 403). */
function toBody(
  values: OperationalFormValues,
  fields: readonly OperationalSettingField[],
  version: number,
): UpdateBody {
  const money = (text: string | undefined) => parseRupeeInput(text ?? '') ?? 0;
  const optionalMoney = (text: string | undefined) => (text ? parseRupeeInput(text) : null);
  const all: Omit<Required<UpdateBody>, 'version'> = {
    defaultShippingFee: money(values.defaultShippingFee),
    freeShippingThreshold: optionalMoney(values.freeShippingThreshold),
    maxDeliveryAttempts: values.maxDeliveryAttempts,
    codEnabled: values.codEnabled,
    codFee: money(values.codFee),
    codMaxOrderValue: optionalMoney(values.codMaxOrderValue),
    codReviewOrderValue: optionalMoney(values.codReviewOrderValue),
    codAutoCancelHours: values.codAutoCancelHours,
    returnWindowDays: values.returnWindowDays,
    lowStockDefault: values.lowStockDefault,
    stageSlaMinutes: Object.fromEntries(
      Object.entries(values.stageSlaMinutes).filter(([, minutes]) => typeof minutes === 'number'),
    ) as Record<string, number>,
  };
  return {
    version,
    ...Object.fromEntries(fields.map((field) => [field, all[field]])),
  };
}

/** Shipping, COD, returns, stock and SLA settings, per the user's permissions. */
export function OperationalForm({ settings }: { settings: AdminSettings }) {
  const t = useTranslations('admin.settings.operational');
  const tStatus = useTranslations('admin.settings.operational.slaStatus');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [update, { error }] = useUpdateOperationalSettingsMutation();
  const fields = settings.operationalFields;
  const schema = useMemo(() => operationalSchema(tv).pick([...fields]), [tv, fields]);

  const formik = useFormik<OperationalFormValues>({
    initialValues: initialValues(settings),
    validationSchema: schema,
    onSubmit: async (values, helpers) => {
      try {
        const result = await update(toBody(values, fields, settings.version)).unwrap();
        helpers.resetForm({ values: initialValues(result.settings) });
        void message.success(t('saved'));
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<OperationalFormValues>(err, tv, fields);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  const show = (field: OperationalSettingField, node: ReactNode) =>
    fields.includes(field) ? node : null;
  const shipping = fields.some((f) =>
    ['defaultShippingFee', 'freeShippingThreshold', 'maxDeliveryAttempts'].includes(f),
  );
  const cod = fields.some((f) => f.startsWith('cod'));

  return (
    <FormikForm formik={formik} className={styles.form}>
      <ApiErrorAlert error={error} className={styles.alert} />
      {shipping ? (
        <Card title={t('shipping')}>
          <div className={styles.triple}>
            {show(
              'defaultShippingFee',
              <MoneyField
                formik={formik}
                name="defaultShippingFee"
                label={t('defaultShippingFee')}
                required
              />,
            )}
            {show(
              'freeShippingThreshold',
              <MoneyField
                formik={formik}
                name="freeShippingThreshold"
                label={t('freeShippingThreshold')}
                extra={t('emptyMeansNone')}
              />,
            )}
            {show(
              'maxDeliveryAttempts',
              <NumberField
                formik={formik}
                name="maxDeliveryAttempts"
                label={t('maxDeliveryAttempts')}
                required
              />,
            )}
          </div>
        </Card>
      ) : null}
      {cod ? (
        <Card title={t('cod')}>
          {show(
            'codEnabled',
            <FormField formik={formik} name="codEnabled" label={t('codEnabled')}>
              {({ id }) => (
                <Switch
                  id={id}
                  checked={formik.values.codEnabled}
                  onChange={(checked) => void formik.setFieldValue('codEnabled', checked)}
                />
              )}
            </FormField>,
          )}
          <div className={styles.triple}>
            {show(
              'codFee',
              <MoneyField formik={formik} name="codFee" label={t('codFee')} required />,
            )}
            {show(
              'codMaxOrderValue',
              <MoneyField
                formik={formik}
                name="codMaxOrderValue"
                label={t('codMaxOrderValue')}
                extra={t('emptyMeansNoLimit')}
              />,
            )}
            {show(
              'codReviewOrderValue',
              <MoneyField
                formik={formik}
                name="codReviewOrderValue"
                label={t('codReviewOrderValue')}
                extra={t('codReviewHint')}
              />,
            )}
            {show(
              'codAutoCancelHours',
              <NumberField
                formik={formik}
                name="codAutoCancelHours"
                label={t('codAutoCancelHours')}
                required
              />,
            )}
          </div>
        </Card>
      ) : null}
      {fields.includes('returnWindowDays') || fields.includes('lowStockDefault') ? (
        <Card title={t('general')}>
          <div className={styles.pair}>
            {show(
              'returnWindowDays',
              <NumberField
                formik={formik}
                name="returnWindowDays"
                label={t('returnWindowDays')}
                required
              />,
            )}
            {show(
              'lowStockDefault',
              <NumberField
                formik={formik}
                name="lowStockDefault"
                label={t('lowStockDefault')}
                required
              />,
            )}
          </div>
        </Card>
      ) : null}
      {show(
        'stageSlaMinutes',
        <Card title={t('sla')}>
          <p>{t('slaDescription')}</p>
          <div className={styles.triple}>
            {SLA_ORDER_STATUSES.map((status) => (
              <NumberField
                key={status}
                formik={formik}
                name={`stageSlaMinutes.${status}`}
                label={tStatus(status)}
              />
            ))}
          </div>
        </Card>,
      )}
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
