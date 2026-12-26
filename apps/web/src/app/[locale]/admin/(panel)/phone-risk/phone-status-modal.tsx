'use client';

import { PhoneRiskStatus, RiskRules } from '@storeapp/shared';
import { App, Input, Modal, Radio } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { type PhoneRiskProfile, useSetPhoneRiskMutation } from '@/features/risk/phone-risk-api';
import { phoneRiskSchema } from '@/forms/phone-risk';
import styles from './phone-risk.module.scss';

/** An empty `phone` asks for the number. */
export type PhoneStatusTarget = Pick<PhoneRiskProfile, 'phone' | 'status' | 'reason'>;

/** Blocks, flags or clears a phone number, with the reason. */
export function PhoneStatusModal({
  target,
  onClose,
}: {
  target: PhoneStatusTarget | null;
  onClose: () => void;
}) {
  // Mounted per number, so each opening starts from what is saved.
  return target ? <PhoneStatusForm key={target.phone} target={target} onClose={onClose} /> : null;
}

function PhoneStatusForm({ target, onClose }: { target: PhoneStatusTarget; onClose: () => void }) {
  const t = useTranslations('admin.phoneRisk');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [save, { error }] = useSetPhoneRiskMutation();
  const schema = useMemo(() => phoneRiskSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { phone: target.phone, status: target.status, reason: target.reason ?? '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const { phone, status, reason } = schema.cast(values);
      try {
        await save({ phone, status: status as PhoneRiskStatus, reason: reason ?? null }).unwrap();
        void message.success(t('saved'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  const { status } = formik.values;
  return (
    <Modal
      open
      title={t('form.title')}
      okText={t('form.save')}
      cancelText={t('form.cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <FormField formik={formik} name="phone" label={t('form.phone')} required>
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('phone')}
              type="tel"
              dir="ltr"
              autoComplete="off"
              disabled={Boolean(target.phone)}
            />
          )}
        </FormField>
        <FormField
          formik={formik}
          name="status"
          label={t('form.status')}
          extra={t(`form.hint.${status}`)}
        >
          {({ id }) => (
            <Radio.Group
              id={id}
              value={status}
              onChange={(event) =>
                void formik.setFieldValue('status', event.target.value as PhoneRiskStatus)
              }
              options={Object.values(PhoneRiskStatus).map((value) => ({
                value,
                label: t(`status.${value}`),
              }))}
            />
          )}
        </FormField>
        <FormField
          formik={formik}
          name="reason"
          label={t('form.reason')}
          extra={t('form.reasonHint')}
          required={status !== PhoneRiskStatus.NORMAL}
        >
          {(control) => (
            <Input.TextArea
              {...control}
              {...formik.getFieldProps('reason')}
              rows={3}
              maxLength={RiskRules.REASON_MAX}
            />
          )}
        </FormField>
      </FormikForm>
    </Modal>
  );
}
