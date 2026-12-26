'use client';

import {
  ActorType,
  availableTransitions,
  editableParts,
  formatDateTime,
  FulfillmentIssueStatus,
  type Locale,
  orderMachine,
  OrderStatus,
  Permission,
} from '@storeapp/shared';
import { Alert, App, Button, Result, Skeleton, Space } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { OrderStatusTag, PaymentStatusTag } from '@/components/admin/order-status-tag';
import { PageHeader } from '@/components/admin/page-header';
import { usePermissions } from '@/components/admin/use-permissions';
import { useErrorText } from '@/components/common/use-error-text';
import { useOrderFulfillmentQuery } from '@/features/fulfillment/fulfillment-api';
import { useAdminOrderQuery, useResendTrackingMutation } from '@/features/orders/admin-orders-api';
import { Link } from '@/i18n/navigation';
import styles from '../orders.module.scss';
import { CancelOrderModal } from './cancel-order-modal';
import { ConfirmOrderModal } from './confirm-order-modal';
import { EditOrderDrawer } from './edit-order-drawer';
import { HoldOrderModal } from './hold-order-modal';
import { CustomerCard, ItemsCard, PaymentsCard, RiskCard } from './order-cards';
import { FulfillmentCard } from './fulfillment-card';
import { OrderNotesCard } from './order-notes-card';
import { OrderTimelineCard } from './order-timeline-card';
import { ShipmentCard } from './shipment-card';

/** The warehouse and the courier move the order while somebody looks at it. */
const REFRESH_MS = 15_000;

type Dialog = 'confirm' | 'edit' | 'cancel' | 'hold' | 'release';

/** One order for ADMIN: what is in it, who it is for, what happened, and what to do next. */
export function OrderDetailScreen({ id }: { id: string }) {
  const t = useTranslations('admin.orders.detail');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const { has } = usePermissions();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  // Not under an open form: it must notice (VERSION_CONFLICT) that somebody else was faster.
  const polling = { pollingInterval: dialog ? 0 : REFRESH_MS };
  const { data: order, error, isLoading } = useAdminOrderQuery(id, polling);
  const { data: fulfillment } = useOrderFulfillmentQuery(id, polling);
  const [resend, resending] = useResendTrackingMutation();

  if (isLoading) return <Skeleton active />;
  if (!order) {
    return (
      <Result
        status="404"
        title={t('notFound')}
        extra={
          <>
            <ApiErrorAlert error={error} />
            <Link href="/admin/orders">{t('back')}</Link>
          </>
        }
      />
    );
  }

  // Buttons follow the shared transition table; the API checks every request again.
  const events = new Set(
    availableTransitions(orderMachine, order.status, ActorType.STAFF).map((tr) => tr.event),
  );
  const issueOpen = Boolean(
    fulfillment?.issues.some((issue) => issue.status === FulfillmentIssueStatus.OPEN),
  );
  const canEdit = has(Permission.ORDERS_EDIT) && editableParts(order.status).length > 0;
  const actions = [
    events.has('CONFIRM') && has(Permission.ORDERS_CONFIRM) ? (
      <Button key="confirm" type="primary" onClick={() => setDialog('confirm')}>
        {t('actions.confirm')}
      </Button>
    ) : null,
    canEdit ? (
      <Button key="edit" onClick={() => setDialog('edit')}>
        {t('actions.edit')}
      </Button>
    ) : null,
    events.has('HOLD') && has(Permission.ORDERS_HOLD) ? (
      <Button key="hold" onClick={() => setDialog('hold')}>
        {t('actions.hold')}
      </Button>
    ) : null,
    events.has('RESUME') && has(Permission.ORDERS_HOLD) && !issueOpen ? (
      <Button key="release" onClick={() => setDialog('release')}>
        {t('actions.release')}
      </Button>
    ) : null,
    order.status !== OrderStatus.PENDING_PAYMENT && has(Permission.ORDERS_EDIT) ? (
      <Button
        key="resend"
        loading={resending.isLoading}
        onClick={() =>
          void resend({ id: order.id })
            .unwrap()
            .then(() => message.success(t('resent')))
            .catch((err: unknown) => message.error(errorText(err)))
        }
      >
        {t('actions.resend')}
      </Button>
    ) : null,
    events.has('CANCEL') && has(Permission.ORDERS_CANCEL) ? (
      <Button key="cancel" danger onClick={() => setDialog('cancel')}>
        {t('actions.cancel')}
      </Button>
    ) : null,
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        title={
          <Space wrap>
            <bdi dir="ltr">{order.orderNumber}</bdi>
            <OrderStatusTag status={order.status} />
            <PaymentStatusTag status={order.paymentStatus} />
          </Space>
        }
        description={t('placed', {
          time: formatDateTime(order.placedAt, locale, 'dateTime'),
          method: t(`method.${order.paymentMethod}`),
        })}
        actions={<Space wrap>{actions}</Space>}
      />
      <Space direction="vertical" className={styles.alert}>
        <Link href="/admin/orders">{t('back')}</Link>
        {order.risk.requiresManualReview && order.status === OrderStatus.PENDING_CONFIRMATION ? (
          <Alert type="error" showIcon title={t('needsReview')} />
        ) : null}
        {order.status === OrderStatus.ON_HOLD && order.heldFromStatus ? (
          <Alert type="warning" showIcon title={issueOpen ? t('issueOpen') : t('onHold')} />
        ) : null}
        {order.cancellation ? (
          <Alert
            type="info"
            showIcon
            title={t('cancelled', {
              time: formatDateTime(order.cancellation.at, locale, 'dateTime'),
              reason: order.cancellation.reasonCode
                ? t(`cancelReason.${order.cancellation.reasonCode}` as never)
                : '—',
            })}
            description={order.cancellation.note ? <bdi>{order.cancellation.note}</bdi> : undefined}
          />
        ) : null}
        {order.courier ? (
          <Alert
            type="success"
            showIcon
            title={t('confirmedWith', {
              courier: order.courier.name,
              by: order.confirmedBy ?? '—',
              time: order.confirmedAt ? formatDateTime(order.confirmedAt, locale, 'dateTime') : '—',
            })}
          />
        ) : null}
      </Space>
      <div className={styles.grid}>
        <div className={styles.column}>
          <ItemsCard order={order} />
          <OrderTimelineCard id={order.id} />
        </div>
        <div className={styles.column}>
          {fulfillment ? (
            <>
              <FulfillmentCard order={order} fulfillment={fulfillment} />
              <ShipmentCard order={order} shipments={fulfillment.shipments} />
            </>
          ) : null}
          <CustomerCard order={order} />
          <RiskCard order={order} />
          <PaymentsCard order={order} />
          <OrderNotesCard order={order} />
        </div>
      </div>
      {dialog === 'confirm' ? (
        <ConfirmOrderModal order={order} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'edit' ? <EditOrderDrawer order={order} onClose={() => setDialog(null)} /> : null}
      {dialog === 'cancel' ? (
        <CancelOrderModal order={order} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'hold' || dialog === 'release' ? (
        <HoldOrderModal order={order} mode={dialog} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}
