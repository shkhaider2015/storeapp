'use client';

import { Permission, ShipmentStatus } from '@storeapp/shared';
import { Button } from 'antd';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { usePermissions } from '@/components/admin/use-permissions';
import { type ShipmentSummary } from '@/features/shipments/shipments-api';
import { CancelShipmentModal } from './cancel-shipment-modal';
import { RetryBookingModal } from './retry-booking-modal';

/** Tries a failed booking again; cancels one before the handover (`shipments.manage`). */
export function ShipmentActions({ shipment }: { shipment: ShipmentSummary }) {
  const t = useTranslations('admin.shipments');
  const { has } = usePermissions();
  const [dialog, setDialog] = useState<'retry' | 'cancel' | null>(null);
  const failed = shipment.status === ShipmentStatus.BOOKING_FAILED;
  if (!has(Permission.SHIPMENTS_MANAGE)) return null;
  if (!failed && shipment.status !== ShipmentStatus.BOOKED) return null;
  const close = () => setDialog(null);
  const number = shipment.orderNumber;
  return (
    <>
      {failed ? (
        <Button
          type="primary"
          aria-label={t('retry.openNamed', { number })}
          onClick={() => setDialog('retry')}
        >
          {t('retry.open')}
        </Button>
      ) : (
        <Button
          danger
          aria-label={t('cancel.openNamed', { number })}
          onClick={() => setDialog('cancel')}
        >
          {t('cancel.open')}
        </Button>
      )}
      {dialog === 'retry' ? <RetryBookingModal shipment={shipment} onClose={close} /> : null}
      {dialog === 'cancel' ? <CancelShipmentModal shipment={shipment} onClose={close} /> : null}
    </>
  );
}
