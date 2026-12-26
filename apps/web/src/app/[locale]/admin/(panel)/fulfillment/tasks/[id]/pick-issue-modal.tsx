'use client';

import {
  FulfillmentLimits,
  FulfillmentTaskStatus,
  PICK_ISSUE_TYPES,
  type PickIssueType,
} from '@storeapp/shared';
import { App, Input, Modal, Radio, Typography } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { NumberField } from '@/components/admin/number-fields';
import { type TaskLine, useReportIssueMutation } from '@/features/fulfillment/fulfillment-api';
import { pickIssueSchema } from '@/forms/fulfillment';
import styles from '../../fulfillment.module.scss';

/** A line that is not on the shelf, or damaged. */
export function PickIssueModal({
  taskId,
  line,
  onClose,
}: {
  taskId: string;
  line: TaskLine;
  onClose: () => void;
}) {
  const t = useTranslations('admin.fulfillment.issue');
  const tProblem = useTranslations('admin.fulfillment.problem');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [report, { error }] = useReportIssueMutation();
  const max = line.quantityExpected;
  const schema = useMemo(() => pickIssueSchema(tv, { max }), [tv, max]);
  const formik = useFormik({
    initialValues: { type: '' as PickIssueType | '', quantity: 1 as number | null, note: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const { type, quantity, note } = schema.cast(values);
      try {
        const task = await report({
          id: taskId,
          itemId: line.itemId!,
          type: type as PickIssueType,
          quantity,
          note: note ?? null,
        }).unwrap();
        void message.info(
          task.status === FulfillmentTaskStatus.BLOCKED ? t('held') : t('replaced'),
        );
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  return (
    <Modal
      open
      title={t('title', { sku: line.sku })}
      okText={t('submit')}
      cancelText={t('cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <Typography.Paragraph type="secondary">{t('hint')}</Typography.Paragraph>
        <FormField formik={formik} name="type" label={t('type')} required>
          {({ id }) => (
            <Radio.Group
              id={id}
              value={formik.values.type}
              onChange={(event) => void formik.setFieldValue('type', event.target.value)}
              options={PICK_ISSUE_TYPES.map((value) => ({ value, label: tProblem(value) }))}
            />
          )}
        </FormField>
        <NumberField formik={formik} name="quantity" label={t('quantity')} min={1} required />
        <FormField formik={formik} name="note" label={t('note')}>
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
