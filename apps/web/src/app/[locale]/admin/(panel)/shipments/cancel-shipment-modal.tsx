'use client';

import { FulfillmentLimits } from '@storeapp/shared';
import { App, Input, Modal, Typography } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import {
  type ShipmentSummary,
  useCancelShipmentMutation,
} from '@/features/shipments/shipments-api';
import { cancelShipmentSchema } from '@/forms/fulfillment';
import styles from '../orders/orders.module.scss';

/** Cancels the booking, not the order. */
export function CancelShipmentModal({
  shipment,
  onClose,
}: {
  shipment: ShipmentSummary;
  onClose: () => void;
}) {
  const t = useTranslations('admin.shipments.cancel');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [cancel, { error }] = useCancelShipmentMutation();
  const schema = useMemo(() => cancelShipmentSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { note: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      try {
        await cancel({ id: shipment.id, ...schema.cast(values) }).unwrap();
        void message.success(t('done'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  return (
    <Modal
      open
      title={t('title', { number: shipment.orderNumber })}
      okText={t('submit')}
      okButtonProps={{ danger: true }}
      cancelText={t('cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <Typography.Paragraph type="secondary">{t('hint')}</Typography.Paragraph>
        <FormField formik={formik} name="note" label={t('note')} required>
          {(control) => (
            <Input.TextArea
              {...control}
              {...formik.getFieldProps('note')}
              rows={2}
              maxLength={FulfillmentLimits.NOTE_MAX}
            />
          )}
        </FormField>
      </FormikForm>
    </Modal>
  );
}
