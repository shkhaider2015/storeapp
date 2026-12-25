'use client';

import { type Locale, Permission, ProductLimits } from '@storeapp/shared';
import { App, Button, Select, Tag, Typography } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { usePermissions } from '@/components/admin/use-permissions';
import { type CategoryAttribute } from '@/features/catalog/catalog-api';
import { localName } from '@/features/catalog/localized';
import { type Product, useReplaceAxesMutation } from '@/features/catalog/products-api';
import styles from '../../catalog.module.scss';
import { GenerateDrawer } from './generate-drawer';
import { VariantsTable } from './variants-table';

/** What customers choose between, and every combination that is for sale. */
export function VariantsTab({
  product,
  choices,
  readOnly,
}: {
  product: Product;
  /** Variant attributes of the main category. */
  choices: readonly CategoryAttribute[];
  readOnly: boolean;
}) {
  const t = useTranslations('admin.products.variants');
  const canAdjust = usePermissions().has(Permission.INVENTORY_ADJUST);
  const [adding, setAdding] = useState(false);
  // Without choices there is just the product itself.
  const complete = product.axes.length === 0 && product.variants.length > 0;

  return (
    <>
      <section className={styles.section}>
        <Axes product={product} choices={choices} readOnly={readOnly} />
      </section>
      <section className={styles.section}>
        <Typography.Title level={4} className={styles.sectionTitle}>
          {t('title')}
        </Typography.Title>
        <VariantsTable
          product={product}
          readOnly={readOnly}
          canAdjust={canAdjust}
          addButton={
            readOnly || complete ? null : (
              <Button type="primary" onClick={() => setAdding(true)}>
                {t('add')}
              </Button>
            )
          }
        />
      </section>
      <GenerateDrawer
        open={adding}
        product={product}
        canSetStock={canAdjust}
        onClose={() => setAdding(false)}
      />
    </>
  );
}

function Axes({
  product,
  choices,
  readOnly,
}: {
  product: Product;
  choices: readonly CategoryAttribute[];
  readOnly: boolean;
}) {
  const t = useTranslations('admin.products.axes');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const [replace, { error }] = useReplaceAxesMutation();
  const fixed = readOnly || product.variants.length > 0;
  const formik = useFormik({
    initialValues: { attributeIds: product.axes.map((axis) => axis.id) },
    enableReinitialize: true,
    onSubmit: async ({ attributeIds }) => {
      try {
        await replace({ id: product.id, version: product.version, attributeIds }).unwrap();
        void message.success(t('saved'));
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });

  return (
    <>
      <Typography.Title level={4} className={styles.sectionTitle}>
        {t('title')}
      </Typography.Title>
      {fixed ? (
        <>
          <p>
            {product.axes.length
              ? product.axes.map((axis) => <Tag key={axis.id}>{localName(axis, locale)}</Tag>)
              : t('none')}
          </p>
          {readOnly ? null : (
            <Typography.Paragraph type="secondary">{t('fixed')}</Typography.Paragraph>
          )}
        </>
      ) : (
        <FormikForm formik={formik} className={styles.editorForm}>
          <ApiErrorAlert error={error} className={styles.alert} />
          <FormField formik={formik} name="attributeIds" label={t('label')} extra={t('hint')}>
            {(control) => (
              <Select<string[]>
                {...control}
                mode="multiple"
                className={styles.fullWidth}
                maxCount={ProductLimits.AXES_MAX}
                showSearch={{ optionFilterProp: 'label' }}
                value={formik.values.attributeIds}
                onChange={(ids) => void formik.setFieldValue('attributeIds', ids)}
                options={choices
                  .filter(
                    ({ attribute }) =>
                      attribute.isActive || formik.values.attributeIds.includes(attribute.id),
                  )
                  .map(({ attribute }) => ({
                    value: attribute.id,
                    label: localName(attribute, locale),
                  }))}
              />
            )}
          </FormField>
          <Button htmlType="submit" loading={formik.isSubmitting} disabled={!formik.dirty}>
            {t('save')}
          </Button>
        </FormikForm>
      )}
    </>
  );
}
