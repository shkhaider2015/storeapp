'use client';

import {
  type AdminIssueResolution,
  BalanceChoice,
  CouponDecision,
  ErrorCode,
  IssueResolution,
  OrderAdminLimits,
} from '@storeapp/shared';
import { Alert, App, Input, Modal, Radio } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { usePermissions } from '@/components/admin/use-permissions';
import {
  type FulfillmentIssue,
  useResolveIssueMutation,
} from '@/features/fulfillment/fulfillment-api';
import { type AdminOrder } from '@/features/orders/admin-orders-api';
import { allowedResolutions, resolveIssueSchema } from '@/forms/fulfillment';
import { isApiError } from '@/lib/api/api-error';
import styles from '../orders.module.scss';
import { VariantPicker } from './variant-picker';

const CHANGES_ORDER: readonly string[] = [
  IssueResolution.SUBSTITUTED,
  IssueResolution.LINE_CANCELLED,
  IssueResolution.ORDER_CANCELLED,
];

/**
 * What happens with an item that could not be picked. The API works out what the decision
 * costs; when it needs to know more (coupon, balance) it says so and the question appears.
 */
export function ResolveIssueModal({
  order,
  issue,
  title,
  onClose,
}: {
  order: AdminOrder;
  issue: FulfillmentIssue;
  title: string;
  onClose: () => void;
}) {
  const t = useTranslations('admin.fulfillment.resolve');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const { has } = usePermissions();
  const [resolve, { error }] = useResolveIssueMutation();
  const [asks, setAsks] = useState({ coupon: false, balance: false });
  const [substitute, setSubstitute] = useState<string | null>(null);
  const schema = useMemo(() => resolveIssueSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: {
      resolution: '' as AdminIssueResolution | '',
      variantId: '',
      couponDecision: '' as CouponDecision | '',
      balanceChoice: '' as BalanceChoice | '',
      note: '',
    },
    validationSchema: schema,
    onSubmit: async (values) => {
      const { note } = schema.cast(values);
      const substituted = values.resolution === IssueResolution.SUBSTITUTED;
      try {
        await resolve({
          orderId: order.id,
          issueId: issue.id,
          version: order.version,
          resolution: values.resolution as AdminIssueResolution,
          note: note ?? null,
          variantId: substituted ? values.variantId : undefined,
          couponDecision: values.couponDecision || undefined,
          balanceChoice: values.balanceChoice || undefined,
        }).unwrap();
        void message.success(t('done'));
        onClose();
      } catch (err) {
        if (!isApiError(err)) return;
        if (err.code === ErrorCode.DISCOUNT_DECISION_REQUIRED) {
          setAsks((now) => ({ ...now, coupon: true }));
        }
        if (err.code === ErrorCode.BALANCE_DECISION_REQUIRED) {
          setAsks((now) => ({ ...now, balance: true }));
        }
      }
    },
  });
  const { resolution, couponDecision, balanceChoice } = formik.values;
  const undecided = (asks.coupon && !couponDecision) || (asks.balance && !balanceChoice);
  return (
    <Modal
      open
      width={640}
      title={<bdi>{title}</bdi>}
      okText={t('submit')}
      okButtonProps={{ disabled: undecided }}
      cancelText={t('cancel')}
      confirmLoading={formik.isSubmitting}
      onOk={() => void formik.submitForm()}
      onCancel={onClose}
    >
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <FormField formik={formik} name="resolution" label={t('choice')} required>
          {({ id }) => (
            <Radio.Group
              id={id}
              vertical
              value={resolution}
              onChange={(event) => {
                setAsks({ coupon: false, balance: false });
                void formik.setValues((values) => ({
                  ...values,
                  resolution: event.target.value as AdminIssueResolution,
                  couponDecision: '',
                  balanceChoice: '',
                }));
              }}
              options={allowedResolutions(has).map((value) => ({
                value,
                label: t(`options.${value}`),
              }))}
            />
          )}
        </FormField>
        {CHANGES_ORDER.includes(resolution) ? (
          <Alert type="warning" showIcon className={styles.alert} title={t('agreed')} />
        ) : null}
        {resolution === IssueResolution.SUBSTITUTED ? (
          <FormField
            formik={formik}
            name="variantId"
            label={t('substitute')}
            extra={substitute ? <bdi>{substitute}</bdi> : t('substituteNone')}
            required
          >
            {() => (
              <VariantPicker
                taken={order.lines.filter((l) => l.quantity > 0).map((l) => l.variantId)}
                onAdd={(line) => {
                  setSubstitute(`${line.nameEn} · ${line.sku}`);
                  void formik.setFieldValue('variantId', line.variantId);
                }}
              />
            )}
          </FormField>
        ) : null}
        {asks.coupon ? (
          <FormField formik={formik} name="couponDecision" label={t('coupon')} required>
            {({ id }) => (
              <Radio.Group
                id={id}
                value={couponDecision}
                onChange={(event) =>
                  void formik.setFieldValue('couponDecision', event.target.value)
                }
                options={[
                  { value: CouponDecision.KEEP, label: t('couponKeep') },
                  { value: CouponDecision.REMOVE, label: t('couponRemove') },
                ]}
              />
            )}
          </FormField>
        ) : null}
        {asks.balance ? (
          <FormField formik={formik} name="balanceChoice" label={t('balance')} required>
            {({ id }) => (
              <Radio.Group
                id={id}
                value={balanceChoice}
                onChange={(event) => void formik.setFieldValue('balanceChoice', event.target.value)}
                options={[{ value: BalanceChoice.COLLECT_DIFFERENCE, label: t('collect') }]}
              />
            )}
          </FormField>
        ) : null}
        <FormField
          formik={formik}
          name="note"
          label={t('note')}
          required={resolution === IssueResolution.WAIT_FOR_RESTOCK}
        >
          {(control) => (
            <Input.TextArea
              {...control}
              {...formik.getFieldProps('note')}
              rows={2}
              maxLength={OrderAdminLimits.REASON_MAX}
            />
          )}
        </FormField>
      </FormikForm>
    </Modal>
  );
}
