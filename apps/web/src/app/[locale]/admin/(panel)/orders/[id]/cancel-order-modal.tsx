'use client';

import { AdminCancelReason, ErrorCode, OrderAdminLimits, PaymentStatus } from '@storeapp/shared';
import { Alert, App, Checkbox, Input, Modal, Select } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { type AdminOrder, useCancelAdminOrderMutation } from '@/features/orders/admin-orders-api';
import { adminCancelSchema } from '@/forms/order-admin';
import { isApiError } from '@/lib/api/api-error';
import styles from '../orders.module.scss';

/** Cancels the order before the handover; stock and coupon come back. */
export function CancelOrderModal({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const t = useTranslations('admin.orders.cancel');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [cancel, { error }] = useCancelAdminOrderMutation();
  const schema = useMemo(() => adminCancelSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { reasonCode: '' as AdminCancelReason | '', note: '', force: false },
    validationSchema: schema,
    onSubmit: async (values) => {
      const { reasonCode, note, force } = schema.cast(values);
      try {
        await cancel({
          id: order.id,
          reasonCode: reasonCode as AdminCancelReason,
          note: note ?? null,
          force: force || undefined,
          version: order.version,
        }).unwrap();
        void message.success(t('done'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  const refused = isApiError(error) && error.code === ErrorCode.COURIER_REQUEST_FAILED;
  return (
    <Modal
      open
      title={t('title', { number: order.orderNumber })}
      okText={t('submit')}
      okButtonProps={{ danger: true }}
      cancelText={t('keep')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        {order.paymentStatus === PaymentStatus.PAID ? (
          <Alert type="warning" showIcon className={styles.alert} title={t('paid')} />
        ) : null}
        <ApiErrorAlert error={error} className={styles.alert} />
        {refused || formik.values.force ? (
          <FormField formik={formik} name="force" label={null} extra={t('forceHint')}>
            {({ id }) => (
              <Checkbox
                id={id}
                checked={formik.values.force}
                onChange={(event) => void formik.setFieldValue('force', event.target.checked)}
              >
                {t('force')}
              </Checkbox>
            )}
          </FormField>
        ) : null}
        <FormField formik={formik} name="reasonCode" label={t('reason')} required>
          {({ id, status }) => (
            <Select
              id={id}
              status={status}
              value={formik.values.reasonCode || undefined}
              placeholder={t('choose')}
              onChange={(value) => void formik.setFieldValue('reasonCode', value)}
              options={Object.values(AdminCancelReason).map((value) => ({
                value,
                label: t(`reasons.${value}`),
              }))}
            />
          )}
        </FormField>
        <FormField
          formik={formik}
          name="note"
          label={t('note')}
          required={formik.values.reasonCode === AdminCancelReason.OTHER || formik.values.force}
        >
          {(control) => (
            <Input.TextArea
              {...control}
              {...formik.getFieldProps('note')}
              rows={3}
              maxLength={OrderAdminLimits.NOTE_MAX}
            />
          )}
        </FormField>
      </FormikForm>
    </Modal>
  );
}
