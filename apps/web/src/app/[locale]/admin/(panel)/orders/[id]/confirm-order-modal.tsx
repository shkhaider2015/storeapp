'use client';

import { OrderAdminLimits, Permission, Serviceability } from '@storeapp/shared';
import { Alert, App, Input, Modal, Radio, Space } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { ServiceabilityTag } from '@/components/admin/serviceability-tag';
import { usePermissions } from '@/components/admin/use-permissions';
import {
  type AdminOrder,
  useConfirmOrderMutation,
  useCourierOptionsQuery,
} from '@/features/orders/admin-orders-api';
import { confirmOrderSchema } from '@/forms/order-admin';
import styles from '../orders.module.scss';

/**
 * Confirms the order with a courier that delivers to its city. Couriers that cannot are shown
 * but disabled; the API refuses them too.
 */
export function ConfirmOrderModal({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const t = useTranslations('admin.orders.confirm');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const { has } = usePermissions();
  const options = useCourierOptionsQuery(order.id);
  const [confirm, { error }] = useConfirmOrderMutation();
  const flagged = order.risk.requiresManualReview;
  const schema = useMemo(() => confirmOrderSchema(tv, { flagged }), [tv, flagged]);
  const served = options.data?.filter((o) => o.serviceability === Serviceability.SERVED) ?? [];
  const formik = useFormik({
    initialValues: { courierId: '', note: '' },
    validationSchema: schema,
    enableReinitialize: true,
    onSubmit: async (values) => {
      const { courierId, note } = schema.cast(values);
      try {
        await confirm({
          id: order.id,
          courierId,
          note: note ?? null,
          version: order.version,
        }).unwrap();
        void message.success(t('done'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  const mayConfirmFlagged = !flagged || has(Permission.ORDERS_CONFIRM_FLAGGED);
  return (
    <Modal
      open
      title={t('title', { number: order.orderNumber })}
      okText={t('submit')}
      cancelText={t('cancel')}
      okButtonProps={{ disabled: !mayConfirmFlagged || !served.length }}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        {flagged ? (
          <Alert
            type="warning"
            showIcon
            className={styles.alert}
            title={mayConfirmFlagged ? t('flagged') : t('flaggedNoPermission')}
          />
        ) : null}
        <ApiErrorAlert error={options.error ?? error} className={styles.alert} />
        <FormField formik={formik} name="courierId" label={t('courier')} required>
          {({ id }) => (
            <Radio.Group
              id={id}
              value={formik.values.courierId}
              onChange={(event) => void formik.setFieldValue('courierId', event.target.value)}
            >
              <Space direction="vertical">
                {(options.data ?? []).map((option) => (
                  <Radio
                    key={option.id}
                    value={option.id}
                    disabled={option.serviceability !== Serviceability.SERVED}
                  >
                    {option.name} <ServiceabilityTag value={option.serviceability} />
                    {option.overrideReason ? (
                      <span className={styles.muted}>
                        {' '}
                        <bdi>{option.overrideReason}</bdi>
                      </span>
                    ) : null}
                  </Radio>
                ))}
              </Space>
            </Radio.Group>
          )}
        </FormField>
        {options.data && !served.length ? (
          <Alert type="error" showIcon className={styles.alert} title={t('noCourier')} />
        ) : null}
        <FormField
          formik={formik}
          name="note"
          label={t('note')}
          extra={flagged ? t('noteFlagged') : t('noteHint')}
          required={flagged}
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
