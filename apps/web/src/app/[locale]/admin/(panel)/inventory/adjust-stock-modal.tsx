'use client';

import {
  formatNumber,
  InventoryLimits,
  InventoryMovementType,
  type Locale,
  MANUAL_MOVEMENT_TYPES,
  type ManualMovementType,
} from '@storeapp/shared';
import { App, Input, Modal, Radio } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useRef } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { NumberField } from '@/components/admin/number-fields';
import { useAdjustStockMutation } from '@/features/inventory/inventory-api';
import { type AdjustStockFormValues, adjustStockSchema, stockDelta } from '@/forms/product';
import { newIdempotencyKey } from '@/lib/idempotency-key';
import styles from './inventory.module.scss';

/** The variant whose stock changes. */
export interface StockedVariant {
  variantId: string;
  sku: string;
  stock: number;
}

/** Corrects the stock of a variant, or writes off damaged units, with a reason. */
export function AdjustStockModal({
  variant,
  onClose,
}: {
  variant: StockedVariant | null;
  onClose: () => void;
}) {
  // Mounted per variant, so each opening starts empty.
  return variant ? (
    <AdjustStockForm key={variant.variantId} variant={variant} onClose={onClose} />
  ) : null;
}

function AdjustStockForm({ variant, onClose }: { variant: StockedVariant; onClose: () => void }) {
  const t = useTranslations('admin.inventory');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const [adjust, { error }] = useAdjustStockMutation();
  const schema = useMemo(() => adjustStockSchema(tv, variant.stock), [tv, variant.stock]);
  // Sending the same change again after a lost connection must not count twice.
  const attempt = useRef<{ change: string; key: string } | null>(null);

  const formik = useFormik<AdjustStockFormValues>({
    initialValues: { type: InventoryMovementType.MANUAL_ADJUSTMENT, quantity: null, reason: '' },
    validationSchema: schema,
    onSubmit: async (values) => {
      const body = {
        variantId: variant.variantId,
        type: values.type,
        delta: stockDelta(values),
        reason: values.reason.trim(),
      };
      const change = JSON.stringify(body);
      if (attempt.current?.change !== change) {
        attempt.current = { change, key: newIdempotencyKey() };
      }
      try {
        await adjust({ ...body, idempotencyKey: attempt.current.key }).unwrap();
        void message.success(t('adjust.saved'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  const writeOff = formik.values.type === InventoryMovementType.DAMAGED_WRITE_OFF;
  const valid = formik.values.quantity !== null && !formik.errors.quantity;

  return (
    <Modal
      open
      title={t('adjust.title', { sku: variant.sku })}
      okText={t('adjust.submit')}
      cancelText={t('adjust.cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <p>{t('adjust.current', { stock: formatNumber(variant.stock, locale) })}</p>
        <FormField formik={formik} name="type" label={t('adjust.type')}>
          {({ id }) => (
            <Radio.Group
              id={id}
              value={formik.values.type}
              onChange={(event) =>
                void formik.setFieldValue('type', event.target.value as ManualMovementType)
              }
              options={MANUAL_MOVEMENT_TYPES.map((type) => ({
                value: type,
                label: t(`types.${type}`),
              }))}
            />
          )}
        </FormField>
        <NumberField
          formik={formik}
          name="quantity"
          label={writeOff ? t('adjust.writeOff') : t('adjust.change')}
          extra={writeOff ? undefined : t('adjust.changeHint')}
          min={writeOff ? 0 : -InventoryLimits.QUANTITY_MAX}
          required
        />
        <FormField
          formik={formik}
          name="reason"
          label={t('adjust.reason')}
          extra={t('adjust.reasonHint')}
          required
        >
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('reason')}
              autoComplete="off"
              maxLength={InventoryLimits.REASON_MAX}
            />
          )}
        </FormField>
        <p role="status">
          {valid
            ? t('adjust.result', {
                stock: formatNumber(variant.stock + stockDelta(formik.values), locale),
              })
            : null}
        </p>
      </FormikForm>
    </Modal>
  );
}
