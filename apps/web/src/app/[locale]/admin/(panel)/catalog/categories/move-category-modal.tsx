'use client';

import { type Locale } from '@storeapp/shared';
import { App, Modal, TreeSelect } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { type Category, useMoveCategoryMutation } from '@/features/catalog/catalog-api';
import { subtreeIds, toTree } from '@/features/catalog/category-tree';
import { localName } from '@/features/catalog/localized';
import styles from '../catalog.module.scss';

/** Stands for "no parent" in the select, whose values are category ids. */
const TOP_LEVEL = 'top';

interface MoveProps {
  category: Category;
  categories: readonly Category[];
  onClose: () => void;
}

/** Moves a category, with everything below it, under another parent. */
export function MoveCategoryModal({
  category,
  ...props
}: Omit<MoveProps, 'category'> & { category: Category | null }) {
  // Mounted per category, so each opening starts from its current place.
  return category ? <MoveForm key={category.id} category={category} {...props} /> : null;
}

function MoveForm({ category, categories, onClose }: MoveProps) {
  const t = useTranslations('admin.categories');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const [move, { error }] = useMoveCategoryMutation();
  const options = useMemo(() => {
    const own = subtreeIds(categories, category.id);
    const allowed = categories
      .filter((c) => !own.has(c.id))
      .map((c) => ({ id: c.id, parentId: c.parentId, value: c.id, title: localName(c, locale) }));
    return [{ value: TOP_LEVEL, title: t('topLevel') }, ...toTree(allowed)];
  }, [categories, category.id, locale, t]);

  const formik = useFormik({
    initialValues: { parent: category.parentId ?? TOP_LEVEL },
    onSubmit: async ({ parent }) => {
      try {
        await move({
          id: category.id,
          version: category.version,
          parentId: parent === TOP_LEVEL ? null : parent,
        }).unwrap();
        void message.success(t('moveForm.moved'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });

  return (
    <Modal
      open
      title={t('moveForm.title', { name: localName(category, locale) })}
      okText={t('moveForm.submit')}
      cancelText={t('moveForm.cancel')}
      okButtonProps={{ disabled: !formik.dirty }}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <FormField formik={formik} name="parent" label={t('moveForm.parent')}>
          {(control) => (
            <TreeSelect<string>
              {...control}
              className={styles.fullWidth}
              treeDefaultExpandAll
              showSearch={{ treeNodeFilterProp: 'title' }}
              value={formik.values.parent}
              treeData={options}
              onChange={(value) => void formik.setFieldValue('parent', value)}
            />
          )}
        </FormField>
      </FormikForm>
    </Modal>
  );
}
