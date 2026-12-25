'use client';

import {
  type OperationalSettingField,
  paisaToRupeeInput,
  parseRupeeInput,
  SLA_ORDER_STATUSES,
  type SlaOrderStatus,
} from '@storeapp/shared';
import { App, Button, Card, Input, InputNumber, Switch } from 'antd';
import { type FormikProps, useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { type ReactNode, useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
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
              <Money
                formik={formik}
                name="defaultShippingFee"
                label={t('defaultShippingFee')}
                required
              />,
            )}
            {show(
              'freeShippingThreshold',
              <Money
                formik={formik}
                name="freeShippingThreshold"
                label={t('freeShippingThreshold')}
                extra={t('emptyMeansNone')}
              />,
            )}
            {show(
              'maxDeliveryAttempts',
              <WholeNumber
                formik={formik}
                name="maxDeliveryAttempts"
                label={t('maxDeliveryAttempts')}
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
            {show('codFee', <Money formik={formik} name="codFee" label={t('codFee')} required />)}
            {show(
              'codMaxOrderValue',
              <Money
                formik={formik}
                name="codMaxOrderValue"
                label={t('codMaxOrderValue')}
                extra={t('emptyMeansNoLimit')}
              />,
            )}
            {show(
              'codAutoCancelHours',
              <WholeNumber
                formik={formik}
                name="codAutoCancelHours"
                label={t('codAutoCancelHours')}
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
              <WholeNumber formik={formik} name="returnWindowDays" label={t('returnWindowDays')} />,
            )}
            {show(
              'lowStockDefault',
              <WholeNumber formik={formik} name="lowStockDefault" label={t('lowStockDefault')} />,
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
              <WholeNumber
                key={status}
                formik={formik}
                name={`stageSlaMinutes.${status}`}
                label={tStatus(status)}
                optional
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

function Money({
  formik,
  name,
  label,
  extra,
  required,
}: {
  formik: FormikProps<OperationalFormValues>;
  name: 'defaultShippingFee' | 'freeShippingThreshold' | 'codFee' | 'codMaxOrderValue';
  label: string;
  extra?: string;
  required?: boolean;
}) {
  return (
    <FormField formik={formik} name={name} label={label} extra={extra} required={required}>
      {(control) => (
        <Input {...control} {...formik.getFieldProps(name)} inputMode="decimal" dir="ltr" />
      )}
    </FormField>
  );
}

function WholeNumber({
  formik,
  name,
  label,
  optional,
}: {
  formik: FormikProps<OperationalFormValues>;
  name: string;
  label: string;
  optional?: boolean;
}) {
  const value = formik.getFieldMeta<number | null>(name).value;
  return (
    <FormField formik={formik} name={name} label={label} required={!optional}>
      {(control) => (
        <InputNumber<number>
          {...control}
          className={styles.fullWidth}
          value={value}
          precision={0}
          min={0}
          onChange={(next) => void formik.setFieldValue(name, next ?? null)}
          onBlur={() => void formik.setFieldTouched(name)}
        />
      )}
    </FormField>
  );
}
