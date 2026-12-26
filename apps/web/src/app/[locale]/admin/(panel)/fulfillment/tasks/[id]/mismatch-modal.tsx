'use client';

import {
  FulfillmentLimits,
  type Locale,
  MISMATCH_REASONS,
  type MismatchReason,
} from '@storeapp/shared';
import { App, Input, Modal, Select, Typography } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { localText } from '@/features/catalog/localized';
import { type Task, useReportMismatchMutation } from '@/features/fulfillment/fulfillment-api';
import { mismatchItems, type MismatchValues } from '@/forms/fulfillment';
import styles from '../../fulfillment.module.scss';

/** What is wrong with which line: the order is picked again. */
export function MismatchModal({
  task,
  onClose,
  onDone,
}: {
  task: Task;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('admin.fulfillment.mismatch');
  const tProblem = useTranslations('admin.fulfillment.problem');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const [report, { error }] = useReportMismatchMutation();
  const formik = useFormik({
    initialValues: { reasons: {} as MismatchValues, note: '' },
    onSubmit: async ({ reasons, note }) => {
      try {
        await report({
          id: task.id,
          items: mismatchItems(reasons),
          note: note.trim() || null,
        }).unwrap();
        void message.success(t('done'));
        onDone();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  return (
    <Modal
      open
      title={t('title')}
      okText={t('submit')}
      okButtonProps={{ danger: true, disabled: !mismatchItems(formik.values.reasons).length }}
      cancelText={t('cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <Typography.Paragraph type="secondary">{t('hint')}</Typography.Paragraph>
        {task.lines.map((line) => (
          <div key={line.orderItemId} className={styles.mismatch}>
            <span className={styles.grow}>
              <bdi>{localText(line.nameEn, line.nameUr, locale)}</bdi>{' '}
              <bdi dir="ltr" className={styles.muted}>
                {line.sku}
              </bdi>
            </span>
            <Select<MismatchReason>
              allowClear
              className={styles.grow}
              aria-label={t('reasonOf', { sku: line.sku })}
              placeholder={t('reason')}
              value={formik.values.reasons[line.itemId!] || undefined}
              onChange={(reason: MismatchReason | undefined) =>
                void formik.setFieldValue('reasons', {
                  ...formik.values.reasons,
                  [line.itemId!]: reason ?? '',
                })
              }
              options={MISMATCH_REASONS.map((value) => ({ value, label: tProblem(value) }))}
            />
          </div>
        ))}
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
