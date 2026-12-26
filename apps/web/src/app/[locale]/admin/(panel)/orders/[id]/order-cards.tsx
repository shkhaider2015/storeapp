'use client';

import { formatDateTime, formatMoney, formatNumber, type Locale } from '@storeapp/shared';
import { Card, Descriptions, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { RiskSignals } from '@/components/admin/risk-signals';
import { localText } from '@/features/catalog/localized';
import { optionTexts } from '@/features/cart/option-text';
import { type AdminOrder, type AdminOrderLine } from '@/features/orders/admin-orders-api';
import { Link } from '@/i18n/navigation';
import styles from '../orders.module.scss';

const money = (paisa: number, locale: Locale) => <bdi>{formatMoney(paisa, locale)}</bdi>;

/** The lines, removed ones struck through, and the totals the API worked out. */
export function ItemsCard({ order }: { order: AdminOrder }) {
  const t = useTranslations('admin.orders.detail');
  const locale = useLocale() as Locale;
  const { amounts } = order;
  const columns: TableProps<AdminOrderLine>['columns'] = [
    {
      key: 'product',
      title: t('items.product'),
      render: (_, line) => (
        <span className={`${styles.stack} ${line.quantity === 0 ? styles.removed : ''}`}>
          <bdi>{localText(line.nameEn, line.nameUr, locale)}</bdi>
          <span className={styles.muted}>
            {optionTexts(line.options, locale)
              .map((option) => `${option.name}: ${option.value}`)
              .join(' · ')}{' '}
            <bdi dir="ltr">{line.sku}</bdi>
          </span>
        </span>
      ),
    },
    {
      key: 'price',
      title: t('items.price'),
      align: 'end',
      render: (_, line) => money(line.unitPrice, locale),
    },
    {
      key: 'quantity',
      title: t('items.quantity'),
      align: 'end',
      render: (_, line) =>
        line.quantity === 0 ? <Tag>{t('items.removed')}</Tag> : formatNumber(line.quantity, locale),
    },
    {
      key: 'total',
      title: t('items.total'),
      align: 'end',
      render: (_, line) => money(line.total, locale),
    },
  ];
  const rows: [string, number, boolean?][] = [
    [t('totals.subtotal'), amounts.subtotal],
    [
      t('totals.coupon', { code: amounts.couponCode ?? '' }),
      -amounts.couponDiscount,
      !amounts.couponDiscount,
    ],
    [t('totals.manualDiscount'), -amounts.manualDiscount, !amounts.manualDiscount],
    [
      amounts.shippingFeeOverride === null ? t('totals.shipping') : t('totals.shippingSet'),
      amounts.shippingFee,
    ],
    [t('totals.codFee'), amounts.codFee, !amounts.codFee],
  ];
  return (
    <Card title={t('items.title')}>
      <Table<AdminOrderLine>
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={order.lines}
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
      <Descriptions column={1} size="small" className={`${styles.totals} ${styles.preview}`}>
        {rows
          .filter(([, , hidden]) => !hidden)
          .map(([label, value]) => (
            <Descriptions.Item key={label} label={label}>
              {money(value, locale)}
            </Descriptions.Item>
          ))}
        <Descriptions.Item label={<strong>{t('totals.total')}</strong>}>
          <strong>{money(amounts.total, locale)}</strong>
        </Descriptions.Item>
        {amounts.paidTotal ? (
          <Descriptions.Item label={t('totals.paid')}>
            {money(amounts.paidTotal - amounts.refundedTotal, locale)}
          </Descriptions.Item>
        ) : null}
        <Descriptions.Item label={t('totals.toCollect')}>
          {money(amounts.amountToCollect, locale)}
        </Descriptions.Item>
        {amounts.refundDue ? (
          <Descriptions.Item label={t('totals.refundDue')}>
            {money(amounts.refundDue, locale)}
          </Descriptions.Item>
        ) : null}
      </Descriptions>
    </Card>
  );
}

/** Who ordered, who receives it and where. */
export function CustomerCard({ order }: { order: AdminOrder }) {
  const t = useTranslations('admin.orders.detail');
  const locale = useLocale() as Locale;
  const { contact, recipient, address } = order;
  const place = [
    address.addressLine1,
    address.addressLine2,
    address.area,
    address.landmark,
    localText(address.cityEn, address.cityUr, locale),
    address.postalCode,
  ].filter(Boolean);
  return (
    <Card title={t('customer.title')}>
      <Descriptions column={1} size="small">
        <Descriptions.Item label={t('customer.contact')}>
          <span className={styles.stack}>
            <bdi>{contact.name}</bdi>
            <bdi dir="ltr">{contact.phoneE164}</bdi>
            {contact.email ? <bdi dir="ltr">{contact.email}</bdi> : null}
          </span>
        </Descriptions.Item>
        <Descriptions.Item label={t('customer.recipient')}>
          <span className={styles.stack}>
            <bdi>{recipient.fullName}</bdi>
            <bdi dir="ltr">{recipient.phoneE164}</bdi>
          </span>
        </Descriptions.Item>
        <Descriptions.Item label={t('customer.address')}>
          <bdi>{place.join(', ')}</bdi>
        </Descriptions.Item>
        {order.customerNote ? (
          <Descriptions.Item label={t('customer.note')}>
            <bdi>{order.customerNote}</bdi>
          </Descriptions.Item>
        ) : null}
        <Descriptions.Item label={t('customer.account')}>
          {order.customerId ? t('customer.hasAccount') : t('customer.guest')}
        </Descriptions.Item>
        <Descriptions.Item label={t('customer.tracking')}>
          <a href={order.trackingUrl} target="_blank" rel="noreferrer">
            {t('customer.trackingLink')}
          </a>
        </Descriptions.Item>
      </Descriptions>
    </Card>
  );
}

/** Risk signals of this order and how the phone did before. */
export function RiskCard({ order }: { order: AdminOrder }) {
  const t = useTranslations('admin.orders.detail');
  const locale = useLocale() as Locale;
  const { risk } = order;
  const phone = risk.phone;
  return (
    <Card title={t('risk.title')}>
      <RiskSignals signals={risk.signals} score={risk.score} />
      <Descriptions column={1} size="small" className={styles.preview}>
        <Descriptions.Item label={t('risk.phoneStatus')}>
          {phone ? t(`risk.phone.${phone.status}`) : t('risk.phone.NORMAL')}
        </Descriptions.Item>
        <Descriptions.Item label={t('risk.history')}>
          {phone
            ? t('risk.counts', {
                orders: formatNumber(phone.codOrders, locale),
                delivered: formatNumber(phone.delivered, locale),
                failed: formatNumber(phone.refused + phone.returnedRto, locale),
                cancelled: formatNumber(phone.cancelled, locale),
                unreachable: formatNumber(phone.unreachable, locale),
              })
            : t('risk.noHistory')}
        </Descriptions.Item>
      </Descriptions>
      <Link href="/admin/phone-risk">{t('risk.manage')}</Link>
    </Card>
  );
}

/** Online payment attempts, the latest first. */
export function PaymentsCard({ order }: { order: AdminOrder }) {
  const t = useTranslations('admin.orders.detail');
  const locale = useLocale() as Locale;
  if (!order.payments.length) return null;
  return (
    <Card title={t('payments.title')}>
      <Descriptions column={1} size="small">
        {order.payments.map((payment) => (
          <Descriptions.Item
            key={payment.id}
            label={t('payments.attempt', { number: formatNumber(payment.attemptNo, locale) })}
          >
            <span className={styles.stack}>
              <span>
                {t(`payments.status.${payment.status}`)} · {money(payment.amount, locale)}
              </span>
              <span className={styles.muted}>
                {formatDateTime(payment.createdAt, locale, 'dateTime')}
                {payment.failureCode ? (
                  <>
                    {' · '}
                    <bdi dir="ltr">{payment.failureCode}</bdi>
                  </>
                ) : null}
              </span>
            </span>
          </Descriptions.Item>
        ))}
      </Descriptions>
    </Card>
  );
}
