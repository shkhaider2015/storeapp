'use client';

import { DeleteOutlined } from '@ant-design/icons';
import {
  BalanceChoice,
  CouponDecision,
  editableParts,
  formatMoney,
  type Locale,
  OrderAdminLimits,
  type OrderEditPart,
  Permission,
  Serviceability,
} from '@storeapp/shared';
import {
  Alert,
  App,
  Button,
  Descriptions,
  Divider,
  Drawer,
  Input,
  InputNumber,
  Radio,
  Select,
  Space,
} from 'antd';
import { type FormikProps, useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { MoneyField } from '@/components/admin/number-fields';
import { ServiceabilityTag } from '@/components/admin/serviceability-tag';
import { usePermissions } from '@/components/admin/use-permissions';
import { useCitiesQuery } from '@/features/account/account-api';
import { localText } from '@/features/catalog/localized';
import {
  type AdminOrder,
  type OrderEditPreview,
  useEditOrderMutation,
  usePreviewOrderEditMutation,
} from '@/features/orders/admin-orders-api';
import {
  EDIT_LIMITS,
  hasEdits,
  orderEditSchema,
  type OrderEditValues,
  toEditRequest,
  toEditValues,
} from '@/forms/order-admin';
import styles from '../orders.module.scss';
import { VariantPicker } from './variant-picker';

/**
 * Edits an order (docs/11-workflows.md §6). The API recalculates everything; the drawer shows
 * its preview first, asks for the decisions the preview names, then saves with a reason.
 */
export function EditOrderDrawer({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const t = useTranslations('admin.orders.edit');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const { has } = usePermissions();
  const [runPreview, previewing] = usePreviewOrderEditMutation();
  const [save, saving] = useEditOrderMutation();
  const [preview, setPreview] = useState<{ key: string; result: OrderEditPreview } | null>(null);
  const schema = useMemo(() => orderEditSchema(tv), [tv]);
  const parts = new Set<OrderEditPart>(editableParts(order.status));
  const initialValues = useMemo(() => toEditValues(order), [order]);

  const formik = useFormik<OrderEditValues>({
    initialValues,
    validationSchema: schema,
    onSubmit: async (values) => {
      try {
        await save({
          id: order.id,
          body: {
            ...toEditRequest(order, values),
            version: order.version,
            reason: values.reason.trim(),
          },
        }).unwrap();
        void message.success(t('saved'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  const request = toEditRequest(order, formik.values);
  const key = JSON.stringify(request);
  const current = preview?.key === key ? preview.result : null;
  const changed = hasEdits(order, formik.values);
  const undecided =
    current !== null &&
    ((current.couponDecisionRequired && !formik.values.couponDecision) ||
      (current.balanceChoiceRequired && !formik.values.balanceChoice) ||
      (current.courierRequired && !formik.values.courierId) ||
      current.lines.some((line) => line.problem));

  const check = async () => {
    const errors = await formik.validateForm();
    const { reason: _, ...others } = errors;
    if (Object.keys(others).length) {
      void formik.setTouched(Object.fromEntries(Object.keys(others).map((k) => [k, true])));
      return;
    }
    try {
      const result = await runPreview({ id: order.id, body: request }).unwrap();
      setPreview({ key, result });
    } catch {
      // Shown by ApiErrorAlert.
    }
  };

  return (
    <Drawer
      open
      size="large"
      title={t('title', { number: order.orderNumber })}
      onClose={onClose}
      footer={
        <Space>
          <Button onClick={() => void check()} loading={previewing.isLoading} disabled={!changed}>
            {t('check')}
          </Button>
          <Button
            type="primary"
            onClick={() => void formik.submitForm()}
            loading={formik.isSubmitting}
            disabled={!current || undecided}
          >
            {t('save')}
          </Button>
          <Button onClick={onClose}>{t('cancel')}</Button>
        </Space>
      }
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={saving.error ?? previewing.error} className={styles.alert} />
        <ContactSection formik={formik} disabled={!parts.has('CONTACT')} />
        <AddressSection formik={formik} disabled={!parts.has('ADDRESS')} />
        <LinesSection formik={formik} disabled={!parts.has('ITEMS')} />
        <Divider titlePlacement="start">{t('charges')}</Divider>
        <Space wrap align="start">
          <MoneyField
            formik={formik}
            name="shippingFee"
            label={t('shippingFee')}
            extra={t('shippingFeeHint')}
            disabled={!parts.has('CHARGES')}
          />
          <MoneyField
            formik={formik}
            name="manualDiscount"
            label={t('manualDiscount')}
            extra={
              has(Permission.ORDERS_EDIT_DISCOUNT)
                ? t('manualDiscountHint')
                : t('noDiscountPermission')
            }
            disabled={!parts.has('CHARGES') || !has(Permission.ORDERS_EDIT_DISCOUNT)}
          />
        </Space>
        {order.amounts.couponCode && parts.has('CHARGES') && !current?.couponDecisionRequired ? (
          <FormField
            formik={formik}
            name="couponDecision"
            label={t('coupon', { code: order.amounts.couponCode })}
          >
            {({ id }) => (
              <Radio.Group
                id={id}
                value={formik.values.couponDecision === CouponDecision.REMOVE ? 'REMOVE' : ''}
                onChange={(event) =>
                  void formik.setFieldValue('couponDecision', event.target.value as string)
                }
                options={[
                  { value: '', label: t('couponKeepAsIs') },
                  {
                    value: CouponDecision.REMOVE,
                    label: t('couponRemove'),
                    disabled: !has(Permission.ORDERS_EDIT_DISCOUNT),
                  },
                ]}
              />
            )}
          </FormField>
        ) : null}

        {current ? <PreviewPanel preview={current} formik={formik} /> : null}

        <FormField
          formik={formik}
          name="reason"
          label={t('reason')}
          extra={t('reasonHint')}
          required
        >
          {(control) => (
            <Input.TextArea
              {...control}
              {...formik.getFieldProps('reason')}
              rows={2}
              maxLength={EDIT_LIMITS.reason}
            />
          )}
        </FormField>
      </FormikForm>
    </Drawer>
  );
}

type Formik = FormikProps<OrderEditValues>;

function ContactSection({ formik, disabled }: { formik: Formik; disabled: boolean }) {
  const t = useTranslations('admin.orders.edit');
  const text = (name: keyof OrderEditValues, label: string, max: number, ltr = false) => (
    <FormField formik={formik} name={name} label={label} required={name !== 'contactEmail'}>
      {(control) => (
        <Input
          {...control}
          {...formik.getFieldProps(name)}
          maxLength={max}
          disabled={disabled}
          dir={ltr ? 'ltr' : undefined}
          type={name.endsWith('Phone') ? 'tel' : undefined}
        />
      )}
    </FormField>
  );
  return (
    <>
      <Divider titlePlacement="start">{t('contact')}</Divider>
      {disabled ? (
        <Alert type="info" showIcon className={styles.alert} title={t('locked')} />
      ) : null}
      <Space wrap align="start">
        {text('contactName', t('contactName'), EDIT_LIMITS.name)}
        {text('contactPhone', t('contactPhone'), 20, true)}
        {text('contactEmail', t('contactEmail'), EDIT_LIMITS.email, true)}
      </Space>
      <Space wrap align="start">
        {text('recipientName', t('recipientName'), EDIT_LIMITS.name)}
        {text('recipientPhone', t('recipientPhone'), 20, true)}
      </Space>
    </>
  );
}

function AddressSection({ formik, disabled }: { formik: Formik; disabled: boolean }) {
  const t = useTranslations('admin.orders.edit');
  const locale = useLocale() as Locale;
  const cities = useCitiesQuery();
  const text = (name: keyof OrderEditValues, label: string, max: number, required = false) => (
    <FormField formik={formik} name={name} label={label} required={required}>
      {(control) => (
        <Input {...control} {...formik.getFieldProps(name)} maxLength={max} disabled={disabled} />
      )}
    </FormField>
  );
  return (
    <>
      <Divider titlePlacement="start">{t('address')}</Divider>
      <FormField formik={formik} name="cityId" label={t('city')} extra={t('cityHint')} required>
        {({ id, status }) => (
          <Select
            id={id}
            status={status}
            showSearch={{ optionFilterProp: 'label' }}
            disabled={disabled}
            value={formik.values.cityId}
            loading={cities.isFetching}
            onChange={(value) => void formik.setFieldValue('cityId', value)}
            options={(cities.data ?? []).map((city) => ({
              value: city.id,
              label: localText(city.nameEn, city.nameUr, locale),
            }))}
          />
        )}
      </FormField>
      {text('addressLine1', t('addressLine1'), EDIT_LIMITS.line, true)}
      {text('addressLine2', t('addressLine2'), EDIT_LIMITS.line)}
      <Space wrap align="start">
        {text('area', t('area'), EDIT_LIMITS.area)}
        {text('landmark', t('landmark'), EDIT_LIMITS.landmark)}
        {text('postalCode', t('postalCode'), 10)}
      </Space>
    </>
  );
}

function LinesSection({ formik, disabled }: { formik: Formik; disabled: boolean }) {
  const t = useTranslations('admin.orders.edit');
  const locale = useLocale() as Locale;
  const { lines } = formik.values;
  const setLines = (next: OrderEditValues['lines']) => void formik.setFieldValue('lines', next);
  const linesError = typeof formik.errors.lines === 'string' ? formik.errors.lines : null;
  return (
    <>
      <Divider titlePlacement="start">{t('items')}</Divider>
      {lines.map((line, index) => (
        <div key={line.itemId ?? line.variantId} className={styles.lineEditor}>
          <span className={`${styles.lineName} ${line.quantity === 0 ? styles.removed : ''}`}>
            <bdi>{localText(line.nameEn, line.nameUr, locale)}</bdi>{' '}
            <bdi dir="ltr" className={styles.muted}>
              {line.sku}
            </bdi>{' '}
            · <bdi>{formatMoney(line.unitPrice, locale)}</bdi>
          </span>
          <InputNumber<number>
            aria-label={t('quantityOf', { sku: line.sku })}
            min={0}
            max={OrderAdminLimits.LINE_QUANTITY_MAX}
            precision={0}
            disabled={disabled}
            value={line.quantity}
            onChange={(value) =>
              setLines(lines.map((l, i) => (i === index ? { ...l, quantity: value ?? 0 } : l)))
            }
          />
          <Button
            icon={<DeleteOutlined />}
            aria-label={t('removeLine', { sku: line.sku })}
            disabled={disabled || line.quantity === 0}
            onClick={() =>
              setLines(
                line.itemId === null
                  ? lines.filter((_, i) => i !== index)
                  : lines.map((l, i) => (i === index ? { ...l, quantity: 0 } : l)),
              )
            }
          />
        </div>
      ))}
      {linesError && formik.touched.lines ? (
        <Alert type="error" showIcon className={styles.alert} title={linesError} />
      ) : null}
      <div className={styles.preview}>
        <VariantPicker
          disabled={disabled}
          taken={lines.filter((line) => line.quantity > 0).map((line) => line.variantId)}
          onAdd={(line) => setLines([...lines, line])}
        />
      </div>
    </>
  );
}

/** What the API says the edit does, and the decisions it still needs. */
function PreviewPanel({ preview, formik }: { preview: OrderEditPreview; formik: Formik }) {
  const t = useTranslations('admin.orders.edit');
  const locale = useLocale() as Locale;
  const money = (paisa: number) => <bdi>{formatMoney(paisa, locale)}</bdi>;
  const { before, after, balance } = preview;
  return (
    <div className={styles.preview}>
      <Divider titlePlacement="start">{t('preview')}</Divider>
      <Descriptions column={1} size="small" bordered>
        <Descriptions.Item label={t('subtotal')}>
          {money(before.subtotal)} → {money(after.subtotal)}
        </Descriptions.Item>
        <Descriptions.Item label={t('discount')}>
          {money(before.discountTotal)} → {money(after.discountTotal)}
        </Descriptions.Item>
        <Descriptions.Item label={t('shipping')}>
          {money(before.shippingFee)} → {money(after.shippingFee)}
        </Descriptions.Item>
        <Descriptions.Item label={<strong>{t('total')}</strong>}>
          <strong>
            {money(before.total)} → {money(after.total)}
          </strong>
        </Descriptions.Item>
        {balance.action !== 'NONE' ? (
          <Descriptions.Item label={t('balance')}>
            {t(`balanceAction.${balance.action}`, { amount: formatMoney(balance.amount, locale) })}
          </Descriptions.Item>
        ) : null}
      </Descriptions>
      {preview.restart ? (
        <Alert type="warning" showIcon className={styles.preview} title={t('restart')} />
      ) : null}
      {preview.courierAction !== 'NONE' ? (
        <Alert
          type="warning"
          showIcon
          className={styles.preview}
          title={t(`courierAction.${preview.courierAction}`)}
        />
      ) : null}
      {preview.lines.some((line) => line.problem) ? (
        <Alert type="error" showIcon className={styles.preview} title={t('notEnoughStock')} />
      ) : null}
      {preview.couponDecisionRequired ? (
        <FormField
          formik={formik}
          name="couponDecision"
          label={t('belowMinimum', { code: preview.couponCode ?? '' })}
          required
        >
          {({ id }) => (
            <Radio.Group
              id={id}
              value={formik.values.couponDecision}
              onChange={(event) =>
                void formik.setFieldValue('couponDecision', event.target.value as CouponDecision)
              }
              options={[
                { value: CouponDecision.KEEP, label: t('couponKeep') },
                { value: CouponDecision.REMOVE, label: t('couponRemove') },
              ]}
            />
          )}
        </FormField>
      ) : null}
      {preview.balanceChoiceRequired ? (
        <FormField formik={formik} name="balanceChoice" label={t('balanceChoice')} required>
          {({ id }) => (
            <Radio.Group
              id={id}
              value={formik.values.balanceChoice}
              onChange={(event) =>
                void formik.setFieldValue('balanceChoice', event.target.value as BalanceChoice)
              }
              options={[
                {
                  value: BalanceChoice.COLLECT_DIFFERENCE,
                  label: t('collectDifference', { amount: formatMoney(balance.amount, locale) }),
                },
              ]}
            />
          )}
        </FormField>
      ) : null}
      {preview.courierRequired ? (
        <FormField formik={formik} name="courierId" label={t('newCourier')} required>
          {({ id }) => (
            <Radio.Group
              id={id}
              value={formik.values.courierId}
              onChange={(event) =>
                void formik.setFieldValue('courierId', event.target.value as string)
              }
            >
              <Space direction="vertical">
                {preview.courierOptions.map((option) => (
                  <Radio
                    key={option.id}
                    value={option.id}
                    disabled={option.serviceability !== Serviceability.SERVED}
                  >
                    {option.name} <ServiceabilityTag value={option.serviceability} />
                  </Radio>
                ))}
              </Space>
            </Radio.Group>
          )}
        </FormField>
      ) : null}
    </div>
  );
}
