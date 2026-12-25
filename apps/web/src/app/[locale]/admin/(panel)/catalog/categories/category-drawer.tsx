'use client';

import { CatalogLimits, CategoryStatus, type Locale, slugify } from '@storeapp/shared';
import { App, Button, Collapse, Drawer, Input, Select, Space, Switch } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { BilingualField } from '@/components/admin/bilingual-field';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import {
  type Category,
  useCreateCategoryMutation,
  useUpdateCategoryMutation,
} from '@/features/catalog/catalog-api';
import { localName } from '@/features/catalog/localized';
import { type CategoryFormValues, categorySchema, RETURNABLE_CHOICES } from '@/forms/catalog';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from '../catalog.module.scss';

/** Edit `category`, or create one under `parent` (or at the top level). */
export interface CategoryDrawerTarget {
  category?: Category;
  parent?: Category;
}

const FIELDS = [
  'nameEn',
  'nameUr',
  'slug',
  'descriptionEn',
  'descriptionUr',
  'seoTitleEn',
  'seoTitleUr',
  'seoDescriptionEn',
  'seoDescriptionUr',
] as const;

export function CategoryDrawer({
  target,
  onClose,
}: {
  target: CategoryDrawerTarget | null;
  onClose: () => void;
}) {
  const t = useTranslations('admin.categories.form');
  const locale = useLocale() as Locale;
  const title = target?.category
    ? t('editTitle')
    : target?.parent
      ? t('createChildTitle', { parent: localName(target.parent, locale) })
      : t('createTitle');
  return (
    <Drawer open={target !== null} onClose={onClose} destroyOnHidden size={720} title={title}>
      {target ? <CategoryForm {...target} onDone={onClose} /> : null}
    </Drawer>
  );
}

function CategoryForm({ category, parent, onDone }: CategoryDrawerTarget & { onDone: () => void }) {
  const t = useTranslations('admin.categories.form');
  const tReturnable = useTranslations('admin.categories.returnable');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [create, createState] = useCreateCategoryMutation();
  const [update, updateState] = useUpdateCategoryMutation();
  const published = category?.status === CategoryStatus.PUBLISHED;
  const topLevel = category ? category.parentId === null : !parent;
  const schema = useMemo(() => categorySchema(tv, { published }), [tv, published]);

  const formik = useFormik<CategoryFormValues>({
    initialValues: {
      nameEn: category?.nameEn ?? '',
      nameUr: category?.nameUr ?? '',
      slug: category?.slug ?? '',
      descriptionEn: category?.descriptionEn ?? '',
      descriptionUr: category?.descriptionUr ?? '',
      seoTitleEn: category?.seoTitleEn ?? '',
      seoTitleUr: category?.seoTitleUr ?? '',
      seoDescriptionEn: category?.seoDescriptionEn ?? '',
      seoDescriptionUr: category?.seoDescriptionUr ?? '',
      returnable: returnableChoice(category ? category.isReturnable : topLevel ? true : null),
      isActive: category?.isActive ?? true,
    },
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const { returnable, ...values } = schema.cast(raw);
      const body = {
        ...values,
        isReturnable: returnable === 'inherit' ? null : returnable === 'yes',
      };
      const request = category
        ? update({ id: category.id, version: category.version, ...body })
        : create({ parentId: parent?.id ?? null, ...body });
      try {
        await request.unwrap();
        void message.success(category ? t('saved') : t('created'));
        onDone();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<CategoryFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  return (
    <FormikForm formik={formik}>
      <ApiErrorAlert error={createState.error ?? updateState.error} className={styles.alert} />
      <BilingualField
        formik={formik}
        name="name"
        label={t('name')}
        required
        onEnglishChange={(text) => {
          // Follows the English text until someone writes their own.
          if (!category && formik.values.slug === slugify(formik.values.nameEn)) {
            void formik.setFieldValue('slug', slugify(text));
          }
        }}
      />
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
      <BilingualField formik={formik} name="description" label={t('text')} multiline />
      <div className={styles.pair}>
        <FormField
          formik={formik}
          name="returnable"
          label={t('returnable')}
          extra={t('returnableHint')}
        >
          {(control) => (
            <Select<string>
              {...control}
              value={formik.values.returnable}
              onChange={(value) => void formik.setFieldValue('returnable', value)}
              options={RETURNABLE_CHOICES.filter((c) => c !== 'inherit' || !topLevel).map((c) => ({
                value: c,
                label: tReturnable(c),
              }))}
            />
          )}
        </FormField>
        <FormField formik={formik} name="isActive" label={t('isActive')} extra={t('isActiveHint')}>
          {({ id }) => (
            <Switch
              id={id}
              checked={formik.values.isActive}
              onChange={(checked) => void formik.setFieldValue('isActive', checked)}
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
      <Space>
        <Button type="primary" htmlType="submit" loading={formik.isSubmitting}>
          {category ? t('save') : t('create')}
        </Button>
        <Button onClick={onDone}>{t('cancel')}</Button>
      </Space>
    </FormikForm>
  );
}

function returnableChoice(value: boolean | null): CategoryFormValues['returnable'] {
  if (value === null) return 'inherit';
  return value ? 'yes' : 'no';
}
