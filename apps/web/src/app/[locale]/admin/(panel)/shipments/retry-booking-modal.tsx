'use client';

import { Serviceability } from '@storeapp/shared';
import { App, Form, Modal, Radio, Space, Typography } from 'antd';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { ServiceabilityTag } from '@/components/admin/serviceability-tag';
import { useCourierOptionsQuery } from '@/features/orders/admin-orders-api';
import { type ShipmentSummary, useRetryBookingMutation } from '@/features/shipments/shipments-api';
import styles from '../orders/orders.module.scss';

/** Books again, with the same courier or another one that delivers there. */
export function RetryBookingModal({
  shipment,
  onClose,
}: {
  shipment: ShipmentSummary;
  onClose: () => void;
}) {
  const t = useTranslations('admin.shipments.retry');
  const id = useId();
  const { message } = App.useApp();
  const options = useCourierOptionsQuery(shipment.orderId);
  const [retry, { error, isLoading }] = useRetryBookingMutation();
  const [courierId, setCourierId] = useState(shipment.courier.id);
  return (
    <Modal
      open
      title={t('title', { number: shipment.orderNumber })}
      okText={t('submit')}
      cancelText={t('cancel')}
      confirmLoading={isLoading}
      onOk={() =>
        void retry({
          id: shipment.id,
          courierId: courierId === shipment.courier.id ? undefined : courierId,
        })
          .unwrap()
          .then(() => {
            void message.success(t('done'));
            onClose();
          })
          // Shown by ApiErrorAlert.
          .catch(() => undefined)
      }
      onCancel={onClose}
    >
      <ApiErrorAlert error={options.error ?? error} className={styles.alert} />
      <Typography.Paragraph type="secondary">{t('hint')}</Typography.Paragraph>
      <Form.Item label={t('courier')} htmlFor={id} layout="vertical">
        <Radio.Group
          id={id}
          value={courierId}
          onChange={(event) => setCourierId(event.target.value as string)}
        >
          <Space direction="vertical">
            {(options.data ?? []).map((option) => (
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
      </Form.Item>
    </Modal>
  );
}
