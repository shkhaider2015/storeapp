'use client';

import { CatalogLimits, type Locale, ProductStatus } from '@storeapp/shared';
import { App, Button, Collapse, Input, Select, Switch, TreeSelect } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { BilingualField } from '@/components/admin/bilingual-field';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { type Category } from '@/features/catalog/catalog-api';
import { categoryOptions } from '@/features/catalog/category-tree';
import { type Product, useUpdateProductMutation } from '@/features/catalog/products-api';
import { RETURNABLE_CHOICES, returnableChoice } from '@/forms/catalog';
import { type ProductFormValues, productSchema } from '@/forms/product';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from '../../catalog.module.scss';

const TEXTS = [
  'nameUr',
  'shortDescriptionEn',
  'shortDescriptionUr',
  'descriptionEn',
  'descriptionUr',
  'seoTitleEn',
  'seoTitleUr',
  'seoDescriptionEn',
  'seoDescriptionUr',
] as const;
const FIELDS = ['nameEn', 'slug', 'primaryCategoryId', 'categoryIds', ...TEXTS] as const;

function initialValues(product: Product): ProductFormValues {
  return {
    nameEn: product.nameEn,
    slug: product.slug,
    primaryCategoryId: product.primaryCategoryId,
    categoryIds: product.categoryIds,
    returnable: returnableChoice(product.isReturnable),
    isFeatured: product.isFeatured,
    nameUr: product.nameUr ?? '',
    shortDescriptionEn: product.shortDescriptionEn ?? '',
    shortDescriptionUr: product.shortDescriptionUr ?? '',
    descriptionEn: product.descriptionEn ?? '',
    descriptionUr: product.descriptionUr ?? '',
    seoTitleEn: product.seoTitleEn ?? '',
    seoTitleUr: product.seoTitleUr ?? '',
    seoDescriptionEn: product.seoDescriptionEn ?? '',
    seoDescriptionUr: product.seoDescriptionUr ?? '',
  };
}

/** Names, descriptions, categories, returns and search engine texts. */
export function DetailsForm({
  product,
  categories,
  readOnly,
}: {
  product: Product;
  categories: readonly Category[];
  readOnly: boolean;
}) {
  const t = useTranslations('admin.products.form');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const [update, { error }] = useUpdateProductMutation();
  const published = product.status === ProductStatus.PUBLISHED;
  const schema = useMemo(() => productSchema(tv, { published }), [tv, published]);

  const formik = useFormik<ProductFormValues>({
    initialValues: initialValues(product),
    // Another tab's save may bring someone else's newer texts: never overwrite them unseen.
    enableReinitialize: true,
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const { returnable, ...values } = schema.cast(raw);
      try {
        await update({
          id: product.id,
          version: product.version,
          ...values,
          isReturnable: returnable === 'inherit' ? null : returnable === 'yes',
        }).unwrap();
        void message.success(t('saved'));
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<ProductFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });
  const { primaryCategoryId } = formik.values;
  const leaves = useMemo(
    () => categoryOptions(categories, locale, { leavesOnly: true }),
    [categories, locale],
  );
  const others = useMemo(
    () => categoryOptions(categories, locale, { excludeId: primaryCategoryId }),
    [categories, locale, primaryCategoryId],
  );

  return (
    <FormikForm formik={formik} disabled={readOnly} className={styles.editorForm}>
      <ApiErrorAlert error={error} className={styles.alert} />
      <BilingualField formik={formik} name="name" label={t('name')} required />
      <FormField
        formik={formik}
        name="slug"
        label={t('slug')}
        extra={published ? t('slugPublished') : t('slugHint')}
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
      <div className={styles.pair}>
        <FormField
          formik={formik}
          name="primaryCategoryId"
          label={t('category')}
          extra={
            primaryCategoryId === product.primaryCategoryId
              ? t('categoryHint')
              : t('categoryChange')
          }
          required
        >
          {(control) => (
            <TreeSelect<string>
              {...control}
              className={styles.fullWidth}
              treeDefaultExpandAll
              showSearch={{ treeNodeFilterProp: 'title' }}
              value={primaryCategoryId}
              treeData={leaves}
              onChange={(value) => {
                void formik.setValues((values) => ({
                  ...values,
                  primaryCategoryId: value,
                  categoryIds: values.categoryIds.filter((id) => id !== value),
                }));
              }}
            />
          )}
        </FormField>
        <FormField formik={formik} name="categoryIds" label={t('otherCategories')}>
          {(control) => (
            <TreeSelect<string[]>
              {...control}
              className={styles.fullWidth}
              multiple
              allowClear
              treeDefaultExpandAll
              showSearch={{ treeNodeFilterProp: 'title' }}
              value={formik.values.categoryIds}
              treeData={others}
              onChange={(value) => void formik.setFieldValue('categoryIds', value)}
            />
          )}
        </FormField>
      </div>
      <BilingualField
        formik={formik}
        name="shortDescription"
        label={t('shortDescription')}
        multiline
      />
      <BilingualField formik={formik} name="description" label={t('text')} multiline />
      <div className={styles.pair}>
        <FormField formik={formik} name="returnable" label={t('returnable')}>
          {(control) => (
            <Select<string>
              {...control}
              value={formik.values.returnable}
              onChange={(value) => void formik.setFieldValue('returnable', value)}
              options={RETURNABLE_CHOICES.map((choice) => ({
                value: choice,
                label: t(`returnableChoice.${choice}`),
              }))}
            />
          )}
        </FormField>
        <FormField
          formik={formik}
          name="isFeatured"
          label={t('isFeatured')}
          extra={t('isFeaturedHint')}
        >
          {({ id }) => (
            <Switch
              id={id}
              checked={formik.values.isFeatured}
              onChange={(checked) => void formik.setFieldValue('isFeatured', checked)}
            />
          )}
        </FormField>
      </div>
      <Collapse
        className={styles.seo}
        items={[
          {
            key: 'seo',
            label: t('seo'),
            forceRender: true,
            children: (
              <>
                <BilingualField formik={formik} name="seoTitle" label={t('seoTitle')} />
                <BilingualField
                  formik={formik}
                  name="seoDescription"
                  label={t('seoDescription')}
                  multiline
                />
              </>
            ),
          },
        ]}
      />
      {readOnly ? null : (
        <Button
          type="primary"
          htmlType="submit"
          loading={formik.isSubmitting}
          disabled={!formik.dirty}
        >
          {t('save')}
        </Button>
      )}
    </FormikForm>
  );
}
