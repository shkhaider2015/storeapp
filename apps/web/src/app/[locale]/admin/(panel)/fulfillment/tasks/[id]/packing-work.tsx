'use client';

import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  formatMoney,
  formatNumber,
  FulfillmentLimits,
  type Locale,
  ShipmentStatus,
} from '@storeapp/shared';
import { Alert, App, Button, Card, Descriptions, Space, Spin } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { ChecklistLine } from '@/components/admin/checklist-line';
import { FormikForm } from '@/components/admin/formik-form';
import { NumberField } from '@/components/admin/number-fields';
import { DocumentButtons, LabelButton } from '@/components/admin/paper-buttons';
import { useErrorText } from '@/components/common/use-error-text';
import { localText } from '@/features/catalog/localized';
import {
  type Task,
  usePackTaskMutation,
  useReadyTaskMutation,
  useTaskBookingQuery,
} from '@/features/fulfillment/fulfillment-api';
import { type Shipment } from '@/features/shipments/shipments-api';
import { EMPTY_PACKAGE, packagesSchema, packageValues } from '@/forms/fulfillment';
import styles from '../../fulfillment.module.scss';

/** While the courier is being asked, and otherwise: the office may have changed something. */
const WAITING_MS = 2_000;
const IDLE_MS = 15_000;

/** The worker is asking the courier, or fetching the label. */
const isWaiting = (shipment: Shipment | null | undefined) =>
  shipment?.status === ShipmentStatus.PENDING_BOOKING ||
  (shipment?.status === ShipmentStatus.BOOKED && !shipment.hasLabel);

/** Parcels in, booking and label out, then ready for the rider. */
export function PackingWork({
  task,
  working,
  onDone,
}: {
  task: Task;
  working: boolean;
  onDone: () => void;
}) {
  const t = useTranslations('admin.fulfillment');
  const { message } = App.useApp();
  const errorText = useErrorText();
  const [ready, marking] = useReadyTaskMutation();
  const { data: booking } = useTaskBookingQuery(task.id, { skip: !working });
  // The same answer again; this one sets the pace, which depends on the answer.
  useTaskBookingQuery(task.id, {
    skip: !working,
    pollingInterval: isWaiting(booking?.shipment) ? WAITING_MS : IDLE_MS,
  });
  const packing = task.packing!;
  const shipment = booking ? booking.shipment : packing.shipment;
  const asksParcels = !shipment || shipment.status === ShipmentStatus.BOOKING_FAILED;

  return (
    <div className={styles.grid}>
      <div className={styles.column}>
        <Card title={t('pack.contents')}>
          <ul className={styles.list}>
            {task.lines.map((line) => (
              <ChecklistLine key={line.orderItemId} line={line} />
            ))}
          </ul>
        </Card>
        {working && asksParcels ? (
          <ParcelsCard key={shipment?.bookingAttempts} task={task} shipment={shipment} />
        ) : null}
      </div>
      <div className={styles.column}>
        <DeliveryCard task={task} />
        {shipment && !asksParcels ? (
          <Card title={t('pack.papers')}>
            <div className={styles.column} aria-live="polite">
              {shipment.status === ShipmentStatus.PENDING_BOOKING ? (
                <Space>
                  <Spin size="small" />
                  {t('pack.booking')}
                </Space>
              ) : (
                <Alert
                  type="success"
                  showIcon
                  title={t('pack.booked', { tracking: shipment.trackingNumber ?? '' })}
                />
              )}
              {shipment.status === ShipmentStatus.BOOKED && !shipment.hasLabel ? (
                <Space>
                  <Spin size="small" />
                  {t('pack.labelPending')}
                </Space>
              ) : null}
              <Space wrap>
                {shipment.hasLabel ? <LabelButton shipmentId={shipment.id} /> : null}
                <DocumentButtons orderId={task.orderId} locale={task.orderLocale} />
              </Space>
              {working ? (
                <Button
                  type="primary"
                  size="large"
                  disabled={!booking?.ready}
                  loading={marking.isLoading}
                  onClick={() =>
                    void ready({ id: task.id })
                      .unwrap()
                      .then(onDone)
                      .catch((err: unknown) => message.error(errorText(err)))
                  }
                >
                  {t('pack.ready')}
                </Button>
              ) : null}
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function DeliveryCard({ task }: { task: Task }) {
  const t = useTranslations('admin.fulfillment.pack');
  const locale = useLocale() as Locale;
  const packing = task.packing!;
  const place = [
    packing.addressLine1,
    packing.addressLine2,
    packing.area,
    packing.landmark,
    localText(packing.cityEn, packing.cityUr, locale),
  ].filter(Boolean);
  return (
    <Card title={t('delivery')}>
      <Descriptions column={1} size="small">
        <Descriptions.Item label={t('recipient')}>
          <span className={styles.stack}>
            <bdi>{packing.recipientName}</bdi>
            <bdi dir="ltr">{packing.recipientPhoneE164}</bdi>
          </span>
        </Descriptions.Item>
        <Descriptions.Item label={t('address')}>
          <bdi>{place.join(', ')}</bdi>
        </Descriptions.Item>
        {packing.customerNote ? (
          <Descriptions.Item label={t('note')}>
            <bdi>{packing.customerNote}</bdi>
          </Descriptions.Item>
        ) : null}
        <Descriptions.Item label={t('courier')}>{packing.courier?.name ?? '—'}</Descriptions.Item>
        <Descriptions.Item label={t('collect')}>
          <bdi>{formatMoney(packing.amountToCollect, locale)}</bdi>
        </Descriptions.Item>
      </Descriptions>
    </Card>
  );
}

/** Size and weight of every parcel; asks the courier for a booking. */
function ParcelsCard({ task, shipment }: { task: Task; shipment: Shipment | null }) {
  const t = useTranslations('admin.fulfillment.pack');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const [pack, { error }] = usePackTaskMutation();
  const schema = useMemo(() => packagesSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: {
      packages: packageValues(shipment?.packages ?? [], task.packing!.estimatedWeightGrams),
    },
    validationSchema: schema,
    onSubmit: async (values) => {
      try {
        await pack({ id: task.id, ...schema.cast(values) }).unwrap();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  const { packages } = formik.values;
  const setPackages = (next: typeof packages) => void formik.setFieldValue('packages', next);
  return (
    <Card title={t('parcels')}>
      {shipment?.status === ShipmentStatus.BOOKING_FAILED ? (
        <Alert
          type="error"
          showIcon
          role="alert"
          className={styles.alert}
          title={t('failed')}
          description={
            <span className={styles.stack}>
              {shipment.lastBookingError ? <bdi>{shipment.lastBookingError}</bdi> : null}
              {t('failedHint')}
            </span>
          }
        />
      ) : null}
      <ApiErrorAlert error={error} className={styles.alert} />
      <FormikForm formik={formik}>
        {packages.map((_, index) => {
          const number = formatNumber(index + 1, locale);
          const field = (name: string) => `packages[${index}].${name}`;
          return (
            <div
              key={index}
              role="group"
              aria-label={t('parcel', { number })}
              className={styles.parcel}
            >
              <div className={styles.parcelHead}>
                <strong>{t('parcel', { number })}</strong>
                {packages.length > 1 ? (
                  <Button
                    type="text"
                    icon={<DeleteOutlined />}
                    aria-label={t('remove', { number })}
                    onClick={() => setPackages(packages.filter((_, i) => i !== index))}
                  />
                ) : null}
              </div>
              <div className={styles.sizes}>
                <NumberField
                  formik={formik}
                  name={field('weightGrams')}
                  label={t('weight')}
                  unit={t('g')}
                  required
                />
                <NumberField
                  formik={formik}
                  name={field('lengthCm')}
                  label={t('length')}
                  unit={t('cm')}
                  required
                />
                <NumberField
                  formik={formik}
                  name={field('widthCm')}
                  label={t('width')}
                  unit={t('cm')}
                  required
                />
                <NumberField
                  formik={formik}
                  name={field('heightCm')}
                  label={t('height')}
                  unit={t('cm')}
                  required
                />
              </div>
            </div>
          );
        })}
        <div className={styles.footer}>
          <Button
            icon={<PlusOutlined />}
            disabled={packages.length >= FulfillmentLimits.PACKAGES_MAX}
            onClick={() => setPackages([...packages, EMPTY_PACKAGE])}
          >
            {t('add')}
          </Button>
          <Button type="primary" size="large" htmlType="submit" loading={formik.isSubmitting}>
            {shipment ? t('bookAgain') : t('book')}
          </Button>
        </div>
      </FormikForm>
    </Card>
  );
}
