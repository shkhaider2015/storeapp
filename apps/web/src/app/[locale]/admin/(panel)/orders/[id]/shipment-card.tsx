'use client';

import {
  formatDateTime,
  formatNumber,
  type Locale,
  OrderStatus,
  ShipmentStatus,
} from '@storeapp/shared';
import { Alert, Card, Descriptions, Space } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { DocumentButtons, LabelButton } from '@/components/admin/paper-buttons';
import { ShipmentStatusTag } from '@/components/admin/shipment-status-tag';
import { type AdminOrder } from '@/features/orders/admin-orders-api';
import { type Shipment } from '@/features/shipments/shipments-api';
import { ShipmentActions } from '../../shipments/shipment-actions';
import styles from '../orders.module.scss';

/** Orders without papers (the API answers DOCUMENT_NOT_AVAILABLE). */
const NO_PAPERS: readonly OrderStatus[] = [
  OrderStatus.PENDING_PAYMENT,
  OrderStatus.PENDING_CONFIRMATION,
  OrderStatus.CANCELLED,
];

/** The booking with the courier, what to do when it failed, and the papers. */
export function ShipmentCard({ order, shipments }: { order: AdminOrder; shipments: Shipment[] }) {
  const t = useTranslations('admin.shipments');
  const tOrder = useTranslations('admin.orders.detail');
  const locale = useLocale() as Locale;
  const papers = !NO_PAPERS.includes(order.status);
  if (!shipments.length && !papers) return null;
  const current = shipments.find((s) => s.status !== ShipmentStatus.CANCELLED);
  const earlier = shipments.filter((s) => s.status === ShipmentStatus.CANCELLED);
  return (
    <Card title={shipments.length ? t('card.title') : tOrder('documents')}>
      <div className={styles.options}>
        {current ? (
          <>
            {current.status === ShipmentStatus.BOOKING_FAILED ? (
              <Alert
                type="error"
                showIcon
                title={t('status.BOOKING_FAILED')}
                description={
                  current.lastBookingError ? (
                    <>
                      {t('card.error')}: <bdi>{current.lastBookingError}</bdi>
                    </>
                  ) : undefined
                }
              />
            ) : null}
            <Descriptions column={1} size="small">
              <Descriptions.Item label={t('columns.courier')}>
                <Space wrap>
                  {current.courier.name}
                  <ShipmentStatusTag status={current.status} />
                </Space>
              </Descriptions.Item>
              {current.trackingNumber ? (
                <Descriptions.Item label={t('card.tracking')}>
                  <TrackingNumber shipment={current} />
                </Descriptions.Item>
              ) : null}
              <Descriptions.Item label={t('card.parcels')}>
                {formatNumber(current.packages.length, locale)}
              </Descriptions.Item>
            </Descriptions>
            {current.lastLabelError && !current.hasLabel ? (
              <Alert type="warning" showIcon title={t('card.labelError')} />
            ) : null}
            <Space wrap>
              {current.hasLabel ? <LabelButton shipmentId={current.id} /> : null}
              <ShipmentActions shipment={current} />
            </Space>
          </>
        ) : null}
        {papers ? <DocumentButtons orderId={order.id} locale={order.locale} /> : null}
        {earlier.length ? (
          <div className={styles.stack}>
            <strong>{t('card.earlier')}</strong>
            {earlier.map((shipment) => (
              <span key={shipment.id} className={styles.muted}>
                {shipment.courier.name}{' '}
                {shipment.trackingNumber ? <bdi dir="ltr">{shipment.trackingNumber}</bdi> : null}
                {' · '}
                {t('status.CANCELLED')}{' '}
                {shipment.cancelledAt
                  ? formatDateTime(shipment.cancelledAt, locale, 'dateTime')
                  : null}
                {shipment.cancelReason ? (
                  <>
                    {' · '}
                    <bdi>{shipment.cancelReason}</bdi>
                  </>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/** With a link to the courier's page when it has one. */
function TrackingNumber({ shipment }: { shipment: Shipment }) {
  const number = <bdi dir="ltr">{shipment.trackingNumber}</bdi>;
  return shipment.trackingUrl ? (
    <a href={shipment.trackingUrl} target="_blank" rel="noreferrer">
      {number}
    </a>
  ) : (
    number
  );
}
