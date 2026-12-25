'use client';

import { type Locale, ProductLimits } from '@storeapp/shared';
import { App, Button, Drawer, Input, Space } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { MoneyField, NumberField } from '@/components/admin/number-fields';
import {
  combinationLabel,
  toVariantBody,
  variantFormValues,
} from '@/features/catalog/product-form';
import {
  type Product,
  type ProductVariant,
  useUpdateVariantMutation,
} from '@/features/catalog/products-api';
import { type VariantFormValues, variantSchema } from '@/forms/product';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from '../../catalog.module.scss';

const FIELDS = [
  'sku',
  'barcode',
  'price',
  'compareAtPrice',
  'weightGrams',
  'lowStockThreshold',
] as const;

interface VariantProps {
  product: Product;
  variant: ProductVariant;
  onClose: () => void;
}

/** SKU, prices, weight and low-stock level of one variant. */
export function VariantDrawer({
  variant,
  ...props
}: Omit<VariantProps, 'variant'> & { variant: ProductVariant | null }) {
  const t = useTranslations('admin.products.variants');
  const locale = useLocale() as Locale;
  const name = variant && combinationLabel(variant.values, props.product.axes, locale);
  return (
    <Drawer
      open={variant !== null}
      onClose={props.onClose}
      destroyOnHidden
      size={560}
      title={variant ? t('editLabel', { name: name || t('single') }) : null}
    >
      {variant ? <VariantForm variant={variant} {...props} /> : null}
    </Drawer>
  );
}

function VariantForm({ product, variant, onClose }: VariantProps) {
  const t = useTranslations('admin.products.variants');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [update, { error }] = useUpdateVariantMutation();
  const schema = useMemo(() => variantSchema(tv), [tv]);
  const formik = useFormik<VariantFormValues>({
    initialValues: variantFormValues(variant),
    validationSchema: schema,
    onSubmit: async (values, helpers) => {
      try {
        await update({
          id: product.id,
          variantId: variant.id,
          version: variant.version,
          ...toVariantBody(values),
        }).unwrap();
        void message.success(t('saved'));
        onClose();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<VariantFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  return (
    <FormikForm formik={formik}>
      <ApiErrorAlert error={error} className={styles.alert} />
      <FormField formik={formik} name="sku" label={t('sku')} required>
        {(control) => (
          <Input
            {...control}
            {...formik.getFieldProps('sku')}
            dir="ltr"
            autoComplete="off"
            maxLength={ProductLimits.SKU_MAX}
          />
        )}
      </FormField>
      <FormField formik={formik} name="barcode" label={t('barcode')}>
        {(control) => (
          <Input {...control} {...formik.getFieldProps('barcode')} dir="ltr" autoComplete="off" />
        )}
      </FormField>
      <div className={styles.pair}>
        <MoneyField formik={formik} name="price" label={t('price')} required />
        <MoneyField
          formik={formik}
          name="compareAtPrice"
          label={t('oldPrice')}
          extra={t('oldPriceHint')}
        />
        <NumberField formik={formik} name="weightGrams" label={t('weight')} />
        <NumberField
          formik={formik}
          name="lowStockThreshold"
          label={t('lowStock')}
          extra={t('lowStockHint')}
        />
      </div>
      <Space>
        <Button
          type="primary"
          htmlType="submit"
          loading={formik.isSubmitting}
          disabled={!formik.dirty}
        >
          {t('save')}
        </Button>
        <Button onClick={onClose}>{t('cancel')}</Button>
      </Space>
    </FormikForm>
  );
}
