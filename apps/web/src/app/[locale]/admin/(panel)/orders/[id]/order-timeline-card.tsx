'use client';

import { formatDateTime, formatMoney, type Locale } from '@storeapp/shared';
import { Card, Timeline } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { type AdminTimelineEntry, useOrderTimelineQuery } from '@/features/orders/admin-orders-api';
import styles from '../orders.module.scss';

/** Everything that happened to the order, the oldest first. */
export function OrderTimelineCard({ id }: { id: string }) {
  const t = useTranslations('admin.orders.timeline');
  const tStatus = useTranslations('admin.orders.status');
  const tPayment = useTranslations('admin.orders.paymentStatus');
  const tNote = useTranslations('admin.orders.notes.kinds');
  const tPart = useTranslations('admin.orders.edit.parts');
  const locale = useLocale() as Locale;
  const { data, error } = useOrderTimelineQuery(id);

  const describe = (entry: AdminTimelineEntry) => {
    if (entry.status) {
      const { status } = entry;
      const to =
        status.field === 'payment_status'
          ? tPayment(status.to as never)
          : tStatus(status.to as never);
      return (
        <>
          <strong>{to}</strong>
          <span className={styles.muted}>
            {' · '}
            {status.actorName ?? t(`actor.${status.actorType}`)}
          </span>
          {status.note ? (
            <div>
              <bdi>{status.note}</bdi>
            </div>
          ) : null}
        </>
      );
    }
    if (entry.edit) {
      const { edit } = entry;
      return (
        <>
          <strong>
            {t('edited', { parts: edit.parts.map((part) => tPart(part)).join(', ') })}
          </strong>
          <span className={styles.muted}>
            {' · '}
            {edit.by ?? '—'}
          </span>
          <div>
            <bdi>{edit.reason}</bdi>
          </div>
          {edit.totalBefore !== edit.totalAfter ? (
            <div className={styles.muted}>
              {t('total', {
                before: formatMoney(edit.totalBefore, locale),
                after: formatMoney(edit.totalAfter, locale),
              })}
            </div>
          ) : null}
          {edit.restarted ? <div className={styles.muted}>{t('restarted')}</div> : null}
        </>
      );
    }
    const note = entry.note!;
    return (
      <>
        <strong>{tNote(note.kind)}</strong>
        <span className={styles.muted}>
          {' · '}
          {note.by ?? '—'}
        </span>
        {note.body ? (
          <div>
            <bdi>{note.body}</bdi>
          </div>
        ) : null}
      </>
    );
  };

  return (
    <Card title={t('title')}>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Timeline
        items={(data ?? []).map((entry, index) => ({
          key: index,
          color: entry.kind === 'EDIT' ? 'orange' : entry.kind === 'NOTE' ? 'gray' : 'blue',
          children: (
            <>
              <div className={styles.muted}>{formatDateTime(entry.at, locale, 'dateTime')}</div>
              {describe(entry)}
            </>
          ),
        }))}
      />
    </Card>
  );
}
