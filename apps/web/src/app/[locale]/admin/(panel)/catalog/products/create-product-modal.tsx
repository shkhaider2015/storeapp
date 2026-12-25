'use client';

import { CatalogLimits, type Locale, slugify } from '@storeapp/shared';
import { App, Input, Modal, TreeSelect } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { BilingualField } from '@/components/admin/bilingual-field';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { type Category } from '@/features/catalog/catalog-api';
import { categoryOptions } from '@/features/catalog/category-tree';
import { useCreateProductMutation } from '@/features/catalog/products-api';
import { type NewProductFormValues, newProductSchema } from '@/forms/product';
import { serverFieldErrors } from '@/forms/server-errors';
import { useRouter } from '@/i18n/navigation';
import { isApiError } from '@/lib/api/api-error';
import styles from '../catalog.module.scss';

const FIELDS = ['nameEn', 'nameUr', 'slug', 'primaryCategoryId'] as const;

/** Starts a draft with its name and category, then opens its page for the rest. */
export function CreateProductModal({
  categories,
  onClose,
}: {
  categories: readonly Category[];
  onClose: () => void;
}) {
  const t = useTranslations('admin.products.create');
  const tForm = useTranslations('admin.products.form');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { message } = App.useApp();
  const [create, { error }] = useCreateProductMutation();
  const schema = useMemo(() => newProductSchema(tv), [tv]);
  const options = useMemo(
    () => categoryOptions(categories, locale, { leavesOnly: true }),
    [categories, locale],
  );

  const formik = useFormik<NewProductFormValues>({
    initialValues: { nameEn: '', nameUr: '', slug: '', primaryCategoryId: '' },
    validationSchema: schema,
    onSubmit: async (values, helpers) => {
      try {
        const product = await create(schema.cast(values)).unwrap();
        void message.success(t('created'));
        router.push(`/admin/catalog/products/${product.id}`);
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<NewProductFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  return (
    <Modal
      open
      width={720}
      title={t('open')}
      okText={t('submit')}
      cancelText={t('cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <BilingualField
          formik={formik}
          name="name"
          label={tForm('name')}
          required
          onEnglishChange={(text) => {
            // Follows the English text until someone writes their own.
            if (formik.values.slug === slugify(formik.values.nameEn)) {
              void formik.setFieldValue('slug', slugify(text));
            }
          }}
        />
        <FormField
          formik={formik}
          name="slug"
          label={tForm('slug')}
          extra={tForm('slugHint')}
          required
        >
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('slug')}
              dir="ltr"
              autoComplete="off"
              maxLength={CatalogLimits.SLUG_MAX}
            />
          )}
        </FormField>
        <FormField
          formik={formik}
          name="primaryCategoryId"
          label={tForm('category')}
          extra={tForm('categoryHint')}
          required
        >
          {(control) => (
            <TreeSelect<string>
              {...control}
              className={styles.fullWidth}
              treeDefaultExpandAll
              showSearch={{ treeNodeFilterProp: 'title' }}
              value={formik.values.primaryCategoryId || undefined}
              treeData={options}
              onChange={(value) => void formik.setFieldValue('primaryCategoryId', value ?? '')}
              onBlur={() => void formik.setFieldTouched('primaryCategoryId')}
            />
          )}
        </FormField>
      </FormikForm>
    </Modal>
  );
}
