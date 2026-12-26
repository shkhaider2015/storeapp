'use client';

import {
  CouponLimits,
  CouponPaymentRestriction,
  CouponScope,
  CouponType,
  type Locale,
  Permission,
} from '@storeapp/shared';
import { App, Button, Drawer, Input, Select, Space, Spin, Switch, TreeSelect } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { MoneyField, NumberField } from '@/components/admin/number-fields';
import { ProductSelect } from '@/components/admin/product-select';
import { usePermissions } from '@/components/admin/use-permissions';
import { useCategoriesQuery } from '@/features/catalog/catalog-api';
import { categoryOptions } from '@/features/catalog/category-tree';
import { localName } from '@/features/catalog/localized';
import { couponBody, couponFormValues } from '@/features/coupons/coupon-form';
import {
  type Coupon,
  useCouponQuery,
  useCreateCouponMutation,
  useUpdateCouponMutation,
} from '@/features/coupons/coupons-api';
import { type CouponFormValues, couponSchema } from '@/forms/coupon';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from './coupons.module.scss';

const FIELDS = [
  'code',
  'description',
  'value',
  'maxDiscount',
  'minOrderValue',
  'startsAt',
  'endsAt',
  'usageLimitTotal',
  'usageLimitPerCustomer',
  'categoryIds',
  'productIds',
] as const;

/** Create ('new') or edit (a coupon's id) in a drawer; null = closed. */
export function CouponDrawer({
  editing,
  onClose,
}: {
  editing: string | null;
  onClose: () => void;
}) {
  const t = useTranslations('admin.coupons.form');
  const isNew = editing === 'new';
  return (
    <Drawer
      open={editing !== null}
      onClose={onClose}
      destroyOnHidden
      size={720}
      title={isNew ? t('createTitle') : t('editTitle')}
    >
      {isNew ? <CouponForm coupon={null} onDone={onClose} /> : null}
      {editing && !isNew ? <EditCoupon id={editing} onDone={onClose} /> : null}
    </Drawer>
  );
}

function EditCoupon({ id, onDone }: { id: string; onDone: () => void }) {
  // The list doesn't have the categories and products.
  const { data, isFetching, error } = useCouponQuery(id, { refetchOnMountOrArgChange: true });
  if (error) return <ApiErrorAlert error={error} />;
  // Never the cached copy: saving it with the newer version would undo others' changes.
  if (!data || isFetching) return <Spin />;
  return <CouponForm coupon={data} onDone={onDone} />;
}

function CouponForm({ coupon: initial, onDone }: { coupon: Coupon | null; onDone: () => void }) {
  const t = useTranslations('admin.coupons.form');
  const tCoupon = useTranslations('admin.coupons');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const canSeeCatalog = usePermissions().has(Permission.CATALOG_VIEW);
  const { data: categories } = useCategoriesQuery(undefined, { skip: !canSeeCatalog });
  const [create, createState] = useCreateCouponMutation();
  const [update, updateState] = useUpdateCouponMutation();
  const schema = useMemo(() => couponSchema(tv), [tv]);

  const formik = useFormik<CouponFormValues>({
    initialValues: couponFormValues(initial),
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const { code, type, ...changes } = couponBody(schema.cast(raw) as CouponFormValues);
      const request = initial
        ? update({ id: initial.id, version: initial.version, ...changes })
        : create({ code, type, ...changes });
      try {
        await request.unwrap();
        void message.success(initial ? t('saved') : t('created'));
        onDone();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<CouponFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });
  const { type, scope } = formik.values;
  const set = (field: keyof CouponFormValues) => (value: unknown) =>
    void formik.setFieldValue(field, value);
  // Without the catalog permission the names in the coupon are all there is to show.
  const categoryTree = categories
    ? categoryOptions(categories, locale)
    : (initial?.categories ?? []).map((c) => ({ value: c.id, title: localName(c, locale) }));

  return (
    <FormikForm formik={formik}>
      <ApiErrorAlert error={createState.error ?? updateState.error} className={styles.alert} />
      <div className={styles.pair}>
        <FormField
          formik={formik}
          name="code"
          label={t('code')}
          extra={initial ? t('fixed') : t('codeHint')}
          required={!initial}
        >
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('code')}
              dir="ltr"
              autoComplete="off"
              maxLength={CouponLimits.CODE_MAX}
              disabled={Boolean(initial)}
            />
          )}
        </FormField>
        <FormField formik={formik} name="type" label={t('type')} required={!initial}>
          {(control) => (
            <Select<CouponType>
              {...control}
              disabled={Boolean(initial)}
              value={type}
              // 10 % must not turn into Rs 10.
              onChange={(next) =>
                void formik.setValues({ ...formik.values, type: next, value: '' })
              }
              options={Object.values(CouponType).map((value) => ({
                value,
                label: tCoupon(`type.${value}`),
              }))}
            />
          )}
        </FormField>
        {type === CouponType.FREE_SHIPPING ? null : (
          <MoneyField
            formik={formik}
            name="value"
            label={type === CouponType.PERCENTAGE ? t('percent') : t('amount')}
            required
          />
        )}
        {type === CouponType.PERCENTAGE ? (
          <MoneyField
            formik={formik}
            name="maxDiscount"
            label={t('maxDiscount')}
            extra={t('noLimit')}
          />
        ) : null}
        <MoneyField
          formik={formik}
          name="minOrderValue"
          label={t('minOrderValue')}
          extra={t('minOrderHint')}
        />
      </div>
      <FormField formik={formik} name="scope" label={t('scope')}>
        {(control) => (
          <Select<CouponScope>
            {...control}
            value={scope}
            onChange={set('scope')}
            options={Object.values(CouponScope).map((value) => ({
              value,
              label: tCoupon(`scope.${value}`),
              disabled: value !== CouponScope.ALL && value !== initial?.scope && !canSeeCatalog,
            }))}
          />
        )}
      </FormField>
      {scope === CouponScope.CATEGORIES ? (
        <FormField
          formik={formik}
          name="categoryIds"
          label={t('categories')}
          extra={t('categoriesHint')}
          required
        >
          {(control) => (
            <TreeSelect<string[]>
              {...control}
              multiple
              treeDefaultExpandAll
              showSearch={{ treeNodeFilterProp: 'title' }}
              value={formik.values.categoryIds}
              treeData={categoryTree}
              onChange={set('categoryIds')}
            />
          )}
        </FormField>
      ) : null}
      {scope === CouponScope.PRODUCTS ? (
        <FormField formik={formik} name="productIds" label={t('products')} required>
          {(control) => (
            <ProductSelect
              control={control}
              value={formik.values.productIds}
              initial={initial?.products ?? []}
              onChange={set('productIds')}
            />
          )}
        </FormField>
      ) : null}
      <div className={styles.pair}>
        <FormField
          formik={formik}
          name="excludeSaleItems"
          label={t('excludeSaleItems')}
          extra={t('excludeSaleItemsHint')}
        >
          {({ id }) => (
            <Switch
              id={id}
              checked={formik.values.excludeSaleItems}
              onChange={set('excludeSaleItems')}
            />
          )}
        </FormField>
        <FormField formik={formik} name="paymentMethodRestriction" label={t('payment')}>
          {(control) => (
            <Select<CouponPaymentRestriction>
              {...control}
              value={formik.values.paymentMethodRestriction}
              onChange={set('paymentMethodRestriction')}
              options={Object.values(CouponPaymentRestriction).map((value) => ({
                value,
                label: tCoupon(`payment.${value}`),
              }))}
            />
          )}
        </FormField>
        <FormField formik={formik} name="startsAt" label={t('startsAt')} extra={t('timeHint')}>
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('startsAt')}
              type="datetime-local"
              dir="ltr"
            />
          )}
        </FormField>
        <FormField formik={formik} name="endsAt" label={t('endsAt')} extra={t('timeHint')}>
          {(control) => (
            <Input
              {...control}
              {...formik.getFieldProps('endsAt')}
              type="datetime-local"
              dir="ltr"
            />
          )}
        </FormField>
        <NumberField
          formik={formik}
          name="usageLimitTotal"
          label={t('usageLimitTotal')}
          extra={t('noLimit')}
        />
        <NumberField
          formik={formik}
          name="usageLimitPerCustomer"
          label={t('usageLimitPerCustomer')}
          extra={t('noLimit')}
        />
      </div>
      <FormField
        formik={formik}
        name="description"
        label={t('description')}
        extra={t('descriptionHint')}
      >
        {(control) => (
          <Input.TextArea
            {...control}
            {...formik.getFieldProps('description')}
            value={formik.values.description ?? ''}
            dir="auto"
            autoSize={{ minRows: 2 }}
            maxLength={CouponLimits.DESCRIPTION_MAX}
          />
        )}
      </FormField>
      <FormField formik={formik} name="isActive" label={t('isActive')} extra={t('isActiveHint')}>
        {({ id }) => <Switch id={id} checked={formik.values.isActive} onChange={set('isActive')} />}
      </FormField>
      <Space>
        <Button type="primary" htmlType="submit" loading={formik.isSubmitting}>
          {initial ? t('save') : t('create')}
        </Button>
        <Button onClick={onDone}>{t('cancel')}</Button>
      </Space>
    </FormikForm>
  );
}
