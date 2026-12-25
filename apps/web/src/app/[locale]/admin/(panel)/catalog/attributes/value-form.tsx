'use client';

import { AttributeType, CatalogLimits, type Locale, Patterns, slugify } from '@storeapp/shared';
import { App, Button, ColorPicker, Input, InputNumber, Space, Switch, Typography } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { BilingualField } from '@/components/admin/bilingual-field';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import {
  type Attribute,
  type AttributeValue,
  useCreateAttributeValueMutation,
  useUpdateAttributeValueMutation,
} from '@/features/catalog/catalog-api';
import { localLabel } from '@/features/catalog/localized';
import { type AttributeValueFormValues, attributeValueSchema } from '@/forms/catalog';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from '../catalog.module.scss';

const FIELDS = ['code', 'labelEn', 'labelUr', 'colorHex', 'numericValue'] as const;

/** Adds a value (value = null) or edits one; the fields follow the attribute's type. */
export function ValueForm({
  attribute,
  value,
  onDone,
}: {
  attribute: Attribute;
  value: AttributeValue | null;
  onDone: () => void;
}) {
  const t = useTranslations('admin.attributes.values');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const [create, createState] = useCreateAttributeValueMutation();
  const [update, updateState] = useUpdateAttributeValueMutation();
  const isNumber = attribute.type === AttributeType.NUMBER;
  const isColor = attribute.type === AttributeType.COLOR_SWATCH;
  const schema = useMemo(() => attributeValueSchema(tv, attribute.type), [tv, attribute.type]);

  const formik = useFormik<AttributeValueFormValues>({
    initialValues: {
      code: value?.code ?? '',
      labelEn: value?.labelEn ?? '',
      labelUr: value?.labelUr ?? '',
      colorHex: value?.colorHex ?? '',
      numericValue: value?.numericValue ?? null,
      isActive: value?.isActive ?? true,
    },
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const v = schema.cast(raw) as AttributeValueFormValues;
      const texts = isNumber
        ? {}
        : { labelEn: v.labelEn, labelUr: v.labelUr, ...(isColor && { colorHex: v.colorHex }) };
      const request = value
        ? update({
            attributeId: attribute.id,
            id: value.id,
            version: value.version,
            isActive: v.isActive,
            ...texts,
          })
        : create({
            attributeId: attribute.id,
            isActive: v.isActive,
            ...(isNumber ? { numericValue: v.numericValue ?? 0 } : { code: v.code }),
            ...texts,
          });
      try {
        await request.unwrap();
        void message.success(value ? t('saved') : t('added'));
        onDone();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<AttributeValueFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  return (
    <FormikForm formik={formik} className={styles.valueForm}>
      <Typography.Title level={5} className={styles.sectionTitle}>
        {value ? t('editTitle', { name: localLabel(value, locale) }) : t('addTitle')}
      </Typography.Title>
      <ApiErrorAlert error={createState.error ?? updateState.error} className={styles.alert} />
      {isNumber ? null : (
        <BilingualField
          formik={formik}
          name="label"
          label={t('label')}
          required
          onEnglishChange={(text) => {
            // Follows the English text until someone writes their own.
            if (!value && formik.values.code === slugify(formik.values.labelEn)) {
              void formik.setFieldValue('code', slugify(text));
            }
          }}
        />
      )}
      <div className={styles.pair}>
        {isNumber ? (
          <FormField
            formik={formik}
            name="numericValue"
            label={attribute.unit ? t('numberUnit', { unit: attribute.unit }) : t('number')}
            extra={value ? t('numberFixed') : undefined}
            required={!value}
          >
            {(control) => (
              <InputNumber<number>
                {...control}
                className={styles.fullWidth}
                disabled={Boolean(value)}
                value={formik.values.numericValue}
                min={0}
                max={CatalogLimits.NUMERIC_VALUE_MAX}
                onChange={(next) => void formik.setFieldValue('numericValue', next)}
                onBlur={() => void formik.setFieldTouched('numericValue')}
              />
            )}
          </FormField>
        ) : (
          <FormField
            formik={formik}
            name="code"
            label={t('code')}
            extra={t('codeHint')}
            required={!value}
          >
            {(control) => (
              <Input
                {...control}
                {...formik.getFieldProps('code')}
                dir="ltr"
                autoComplete="off"
                maxLength={CatalogLimits.CODE_MAX}
                disabled={Boolean(value)}
              />
            )}
          </FormField>
        )}
        {isColor ? (
          <FormField formik={formik} name="colorHex" label={t('color')} required>
            {(control) => (
              <div className={styles.colorRow}>
                <Input
                  {...control}
                  {...formik.getFieldProps('colorHex')}
                  dir="ltr"
                  autoComplete="off"
                />
                <ColorPicker
                  aria-label={t('pickColor')}
                  disabledAlpha
                  format="hex"
                  value={
                    Patterns.HEX_COLOR.test(formik.values.colorHex) ? formik.values.colorHex : null
                  }
                  onChangeComplete={(color) =>
                    void formik.setFieldValue('colorHex', color.toHexString().toUpperCase())
                  }
                />
              </div>
            )}
          </FormField>
        ) : null}
        <FormField formik={formik} name="isActive" label={t('isActive')}>
          {({ id }) => (
            <Switch
              id={id}
              checked={formik.values.isActive}
              onChange={(checked) => void formik.setFieldValue('isActive', checked)}
            />
          )}
        </FormField>
      </div>
      <Space>
        <Button type="primary" htmlType="submit" loading={formik.isSubmitting}>
          {value ? t('save') : t('add')}
        </Button>
        {value ? <Button onClick={onDone}>{t('cancel')}</Button> : null}
      </Space>
    </FormikForm>
  );
}
