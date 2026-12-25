'use client';

import {
  ATTRIBUTE_TYPE_RULES,
  AttributeType,
  CatalogLimits,
  type FilterDisplay,
  slugify,
} from '@storeapp/shared';
import { App, Button, Drawer, Input, InputNumber, Select, Space, Switch } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { BilingualField } from '@/components/admin/bilingual-field';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import {
  type Attribute,
  useCreateAttributeMutation,
  useUpdateAttributeMutation,
} from '@/features/catalog/catalog-api';
import { type AttributeFormValues, attributeSchema } from '@/forms/catalog';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from '../catalog.module.scss';

const FIELDS = ['code', 'type', 'nameEn', 'nameUr', 'unit', 'filterDisplay', 'sortOrder'] as const;

/** Create (attribute = null) or edit an attribute. */
export function AttributeDrawer({
  open,
  attribute,
  onClose,
}: {
  open: boolean;
  attribute: Attribute | null;
  onClose: () => void;
}) {
  const t = useTranslations('admin.attributes.form');
  return (
    <Drawer
      open={open}
      onClose={onClose}
      destroyOnHidden
      size={640}
      title={attribute ? t('editTitle') : t('createTitle')}
    >
      {open ? <AttributeForm attribute={attribute} onDone={onClose} /> : null}
    </Drawer>
  );
}

function AttributeForm({ attribute, onDone }: { attribute: Attribute | null; onDone: () => void }) {
  const t = useTranslations('admin.attributes.form');
  const tAttribute = useTranslations('admin.attributes');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [create, createState] = useCreateAttributeMutation();
  const [update, updateState] = useUpdateAttributeMutation();
  const schema = useMemo(() => attributeSchema(tv), [tv]);

  const formik = useFormik<AttributeFormValues>({
    initialValues: {
      code: attribute?.code ?? '',
      type: attribute?.type ?? AttributeType.SELECT,
      nameEn: attribute?.nameEn ?? '',
      nameUr: attribute?.nameUr ?? '',
      unit: attribute?.unit ?? '',
      filterDisplay:
        attribute?.filterDisplay ?? ATTRIBUTE_TYPE_RULES[AttributeType.SELECT].filterDisplays[0]!,
      sortOrder: attribute?.sortOrder ?? 0,
      isActive: attribute?.isActive ?? false,
    },
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const { code, type, ...values } = schema.cast(raw);
      const request = attribute
        ? update({ id: attribute.id, version: attribute.version, ...values })
        : create({ code, type, ...values });
      try {
        await request.unwrap();
        void message.success(attribute ? t('saved') : t('created'));
        onDone();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<AttributeFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });
  const { type } = formik.values;
  const rules = ATTRIBUTE_TYPE_RULES[type];

  const chooseType = (next: AttributeType) =>
    void formik.setValues({
      ...formik.values,
      type: next,
      // What the old type allowed may not fit the new one.
      filterDisplay: ATTRIBUTE_TYPE_RULES[next].filterDisplays[0]!,
      unit: ATTRIBUTE_TYPE_RULES[next].hasUnit ? formik.values.unit : '',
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
          if (!attribute && formik.values.code === slugify(formik.values.nameEn, '_')) {
            void formik.setFieldValue('code', slugify(text, '_'));
          }
        }}
      />
      <div className={styles.pair}>
        <FormField
          formik={formik}
          name="code"
          label={t('code')}
          extra={attribute ? t('codeFixed') : t('codeHint')}
          required={!attribute}
        >
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('code')}
              dir="ltr"
              autoComplete="off"
              maxLength={CatalogLimits.CODE_MAX}
              disabled={Boolean(attribute)}
            />
          )}
        </FormField>
        <FormField
          formik={formik}
          name="type"
          label={t('type')}
          extra={tAttribute(`typeHint.${type}`)}
          required={!attribute}
        >
          {(control) => (
            <Select<AttributeType>
              {...control}
              disabled={Boolean(attribute)}
              value={type}
              onChange={chooseType}
              options={Object.values(AttributeType).map((value) => ({
                value,
                label: tAttribute(`type.${value}`),
              }))}
            />
          )}
        </FormField>
        <FormField formik={formik} name="filterDisplay" label={t('filterDisplay')}>
          {(control) => (
            <Select<FilterDisplay>
              {...control}
              value={formik.values.filterDisplay}
              onChange={(value) => void formik.setFieldValue('filterDisplay', value)}
              options={rules.filterDisplays.map((value) => ({
                value,
                label: tAttribute(`filterDisplay.${value}`),
              }))}
            />
          )}
        </FormField>
        {rules.hasUnit ? (
          <FormField formik={formik} name="unit" label={t('unit')} extra={t('unitHint')}>
            {(control) => (
              <Input
                {...control}
                {...formik.getFieldProps('unit')}
                value={formik.values.unit ?? ''}
                dir="ltr"
                autoComplete="off"
              />
            )}
          </FormField>
        ) : null}
        <FormField
          formik={formik}
          name="sortOrder"
          label={t('sortOrder')}
          extra={t('sortOrderHint')}
        >
          {(control) => (
            <InputNumber<number>
              {...control}
              className={styles.fullWidth}
              value={formik.values.sortOrder}
              precision={0}
              min={0}
              max={CatalogLimits.SORT_ORDER_MAX}
              onChange={(value) => void formik.setFieldValue('sortOrder', value)}
              onBlur={() => void formik.setFieldTouched('sortOrder')}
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
      <Space>
        <Button type="primary" htmlType="submit" loading={formik.isSubmitting}>
          {attribute ? t('save') : t('create')}
        </Button>
        <Button onClick={onDone}>{t('cancel')}</Button>
      </Space>
    </FormikForm>
  );
}
