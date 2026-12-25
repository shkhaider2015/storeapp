'use client';

import { App, Checkbox, Modal } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormikForm } from '@/components/admin/formik-form';
import { MoneyField, NumberField } from '@/components/admin/number-fields';
import { toBulkBody } from '@/features/catalog/product-form';
import { type ProductVariant, useUpdateVariantsMutation } from '@/features/catalog/products-api';
import { type BulkVariantFormValues, bulkVariantSchema } from '@/forms/product';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from '../../catalog.module.scss';

const FIELDS = ['price', 'compareAtPrice', 'weightGrams', 'lowStockThreshold'] as const;

/** Sets the same price, weight or low-stock level for the chosen variants. */
export function BulkEditModal({
  productId,
  variants,
  onClose,
}: {
  productId: string;
  variants: readonly ProductVariant[];
  onClose: () => void;
}) {
  const t = useTranslations('admin.products.variants');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [update, { error }] = useUpdateVariantsMutation();
  const schema = useMemo(() => bulkVariantSchema(tv), [tv]);
  const count = variants.length;
  const formik = useFormik<BulkVariantFormValues>({
    initialValues: {
      price: '',
      removeOldPrice: false,
      compareAtPrice: '',
      weightGrams: null,
      lowStockThreshold: null,
    },
    validationSchema: schema,
    onSubmit: async (values, helpers) => {
      try {
        await update({
          id: productId,
          variants: variants.map(({ id, version }) => ({ id, version })),
          ...toBulkBody(values),
        }).unwrap();
        void message.success(t('bulk.saved', { count }));
        onClose();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<BulkVariantFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });
  const { removeOldPrice } = formik.values;

  return (
    <Modal
      open
      title={t('bulk.title', { count })}
      okText={t('save')}
      cancelText={t('cancel')}
      okButtonProps={{ disabled: Object.keys(toBulkBody(formik.values)).length === 0 }}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <p>{t('bulk.hint')}</p>
        <ApiErrorAlert error={error} className={styles.alert} />
        <div className={styles.pair}>
          <MoneyField formik={formik} name="price" label={t('price')} />
          <MoneyField
            formik={formik}
            name="compareAtPrice"
            label={t('oldPrice')}
            disabled={removeOldPrice}
            extra={
              <Checkbox
                checked={removeOldPrice}
                onChange={({ target }) =>
                  void formik.setValues((values) => ({
                    ...values,
                    removeOldPrice: target.checked,
                    compareAtPrice: '',
                  }))
                }
              >
                {t('bulk.removeOldPrice')}
              </Checkbox>
            }
          />
          <NumberField formik={formik} name="weightGrams" label={t('weight')} />
          <NumberField formik={formik} name="lowStockThreshold" label={t('lowStock')} />
        </div>
      </FormikForm>
    </Modal>
  );
}
