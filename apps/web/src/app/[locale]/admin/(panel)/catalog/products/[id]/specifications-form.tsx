'use client';

import { ATTRIBUTE_TYPE_RULES, AttributeType, type Locale } from '@storeapp/shared';
import { App, Button, Empty, Select, Typography } from 'antd';
import { type FormikProps, useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { BilingualField } from '@/components/admin/bilingual-field';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { NumberField } from '@/components/admin/number-fields';
import {
  type AssignedAttribute,
  type CategoryAttribute,
  useAttributeValuesQuery,
} from '@/features/catalog/catalog-api';
import { localLabel, localName } from '@/features/catalog/localized';
import { toSpecifications } from '@/features/catalog/product-form';
import { type Product, useReplaceSpecificationsMutation } from '@/features/catalog/products-api';
import {
  type SpecificationsFormValues,
  specificationsSchema,
  type SpecificationValues,
} from '@/forms/product';
import styles from '../../catalog.module.scss';

const EMPTY: SpecificationValues = { valueIds: [], textEn: '', textUr: '', numberValue: null };

/** Fabric, notes, fit …: whatever the main category's products have. */
export function SpecificationsForm({
  product,
  attributes,
  readOnly,
}: {
  product: Product;
  attributes: readonly CategoryAttribute[];
  readOnly: boolean;
}) {
  const t = useTranslations('admin.products.specifications');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [replace, { error }] = useReplaceSpecificationsMutation();
  const published = product.status === 'PUBLISHED';
  const schema = useMemo(
    () =>
      specificationsSchema(
        tv,
        attributes.map((a) => a.attribute),
        { published },
      ),
    [tv, attributes, published],
  );

  const formik = useFormik<SpecificationsFormValues>({
    initialValues: {
      specifications: Object.fromEntries(
        attributes.map(({ attribute }) => {
          const saved = product.specifications.find((s) => s.attributeId === attribute.id);
          return [
            attribute.id,
            saved
              ? {
                  valueIds: saved.valueIds,
                  textEn: saved.textEn ?? '',
                  textUr: saved.textUr ?? '',
                  numberValue: saved.numberValue,
                }
              : EMPTY,
          ];
        }),
      ),
    },
    enableReinitialize: true,
    validationSchema: schema,
    onSubmit: async (values) => {
      try {
        await replace({
          id: product.id,
          version: product.version,
          specifications: toSpecifications(values),
        }).unwrap();
        void message.success(t('saved'));
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });

  if (!attributes.length) return <Empty description={t('empty')} />;
  return (
    <FormikForm formik={formik} disabled={readOnly} className={styles.editorForm}>
      <Typography.Paragraph type="secondary">{t('hint')}</Typography.Paragraph>
      <ApiErrorAlert error={error} className={styles.alert} />
      {attributes.map(({ attribute, isRequired }) => (
        <SpecificationField
          key={attribute.id}
          formik={formik}
          attribute={attribute}
          extra={isRequired ? t('required') : undefined}
        />
      ))}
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

interface FieldProps {
  formik: FormikProps<SpecificationsFormValues>;
  attribute: AssignedAttribute;
  extra?: string;
}

function SpecificationField({ formik, attribute, extra }: FieldProps) {
  const locale = useLocale() as Locale;
  const label = localName(attribute, locale);
  const name = `specifications.${attribute.id}`;
  if (attribute.type === AttributeType.NUMBER) {
    return (
      <NumberField
        formik={formik}
        name={`${name}.numberValue`}
        label={label}
        unit={attribute.unit}
        extra={extra}
      />
    );
  }
  if (!ATTRIBUTE_TYPE_RULES[attribute.type].hasValues) {
    return (
      <>
        <BilingualField formik={formik} name={`${name}.text`} label={label} multiline />
        {extra ? <Typography.Paragraph type="secondary">{extra}</Typography.Paragraph> : null}
      </>
    );
  }
  return <ValuesField formik={formik} attribute={attribute} extra={extra} />;
}

function ValuesField({ formik, attribute, extra }: FieldProps) {
  const t = useTranslations('admin.products.specifications');
  const locale = useLocale() as Locale;
  const name = `specifications.${attribute.id}.valueIds`;
  const chosen = formik.values.specifications[attribute.id]?.valueIds ?? [];
  const { data: values = [], isLoading } = useAttributeValuesQuery(attribute.id);
  return (
    <FormField formik={formik} name={name} label={localName(attribute, locale)} extra={extra}>
      {(control) => (
        <Select<string[]>
          {...control}
          mode="multiple"
          className={styles.fullWidth}
          loading={isLoading}
          placeholder={t('choose')}
          showSearch={{ optionFilterProp: 'label' }}
          value={chosen}
          onChange={(ids) => void formik.setFieldValue(name, ids)}
          options={values
            // A value that was switched off later still shows where it is used.
            .filter((value) => value.isActive || chosen.includes(value.id))
            .map((value) => ({ value: value.id, label: localLabel(value, locale) }))}
        />
      )}
    </FormField>
  );
}
