'use client';

import { OrderAdminLimits } from '@storeapp/shared';
import { App, Input, Modal } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import * as yup from 'yup';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import {
  type AdminOrder,
  useHoldOrderMutation,
  useReleaseHoldMutation,
} from '@/features/orders/admin-orders-api';
import { holdOrderSchema } from '@/forms/order-admin';
import { optionalText } from '@/forms/validation';
import styles from '../orders.module.scss';

/** Holds the order (why is required) or releases it (a note is optional). */
export function HoldOrderModal({
  order,
  mode,
  onClose,
}: {
  order: AdminOrder;
  mode: 'hold' | 'release';
  onClose: () => void;
}) {
  const t = useTranslations(`admin.orders.${mode}`);
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [hold, held] = useHoldOrderMutation();
  const [release, released] = useReleaseHoldMutation();
  const schema = useMemo(
    () =>
      mode === 'hold'
        ? holdOrderSchema(tv)
        : yup.object({ note: optionalText(tv, OrderAdminLimits.NOTE_MAX) }),
    [mode, tv],
  );
  const formik = useFormik({
    initialValues: { note: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const note = schema.cast(values).note ?? null;
      try {
        const body = { id: order.id, version: order.version };
        if (mode === 'hold') await hold({ ...body, note: note! }).unwrap();
        else await release({ ...body, note }).unwrap();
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
      title={t('title', { number: order.orderNumber })}
      okText={t('submit')}
      cancelText={t('cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={held.error ?? released.error} className={styles.alert} />
        <FormField formik={formik} name="note" label={t('note')} required={mode === 'hold'}>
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
