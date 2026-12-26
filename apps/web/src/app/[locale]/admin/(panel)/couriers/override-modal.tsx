'use client';

import { CourierLimits, CoverageOverride, type Locale } from '@storeapp/shared';
import { App, Input, Modal, Radio } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { localText } from '@/features/catalog/localized';
import { type CoverageRow, useSetCoverageOverrideMutation } from '@/features/couriers/couriers-api';
import { coverageOverrideSchema } from '@/forms/order-admin';
import styles from './couriers.module.scss';

type Choice = CoverageOverride | 'NONE';

/** Allows or blocks the courier for one city, or leaves it to the courier's list again. */
export function OverrideModal({
  courierId,
  row,
  onClose,
}: {
  courierId: string;
  row: CoverageRow;
  onClose: () => void;
}) {
  const t = useTranslations('admin.couriers');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const [save, { error }] = useSetCoverageOverrideMutation();
  const schema = useMemo(() => coverageOverrideSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: {
      override: (row.override ?? 'NONE') as Choice,
      reason: row.overrideReason ?? '',
    },
    validationSchema: schema,
    onSubmit: async (values) => {
      const { override, reason } = schema.cast(values);
      try {
        await save({
          courierId,
          cityId: row.city.id,
          override: override === 'NONE' ? null : (override as CoverageOverride),
          reason: override === 'NONE' ? null : (reason ?? null),
        }).unwrap();
        void message.success(t('saved'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  return (
    <Modal
      open
      title={t('form.title', { city: localText(row.city.nameEn, row.city.nameUr, locale) })}
      okText={t('form.save')}
      cancelText={t('form.cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <FormField
          formik={formik}
          name="override"
          label={t('form.override')}
          extra={t(`form.hint.${formik.values.override}`)}
        >
          {({ id }) => (
            <Radio.Group
              id={id}
              value={formik.values.override}
              onChange={(event) =>
                void formik.setFieldValue('override', event.target.value as Choice)
              }
              options={(['NONE', CoverageOverride.ALLOW, CoverageOverride.BLOCK] as const).map(
                (value) => ({ value, label: t(`override.${value}`) }),
              )}
            />
          )}
        </FormField>
        <FormField
          formik={formik}
          name="reason"
          label={t('form.reason')}
          required={formik.values.override !== 'NONE'}
        >
          {(control) => (
            <Input.TextArea
              {...control}
              {...formik.getFieldProps('reason')}
              rows={3}
              maxLength={CourierLimits.OVERRIDE_REASON_MAX}
              disabled={formik.values.override === 'NONE'}
            />
          )}
        </FormField>
      </FormikForm>
    </Modal>
  );
}
