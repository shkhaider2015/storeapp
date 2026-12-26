'use client';

import { type Locale } from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ClayCard } from '@/components/clay';
import { type Address } from '@/features/account/account-api';
import { localName } from '@/features/catalog/localized';
import styles from './address-card.module.scss';
import formStyles from './store-form.module.scss';

/** One saved address. Deleting asks again in place. */
export function AddressCard({
  address,
  locale,
  onEdit,
  onDelete,
}: {
  address: Address;
  locale: Locale;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('store.account.addresses');
  const [confirming, setConfirming] = useState(false);
  const name = address.label ?? address.addressLine1;
  const place = [address.area, localName(address.city, locale), address.postalCode];
  return (
    <ClayCard as="article" className={styles.card}>
      <h2 className={styles.title}>
        <bdi>{name}</bdi>
        {address.isDefault ? <span className={styles.badge}>{t('default')}</span> : null}
      </h2>
      <address className={styles.lines}>
        <bdi>{address.fullName}</bdi>
        <bdi>{address.addressLine1}</bdi>
        {address.addressLine2 ? <bdi>{address.addressLine2}</bdi> : null}
        {address.landmark ? <bdi>{address.landmark}</bdi> : null}
        <span>
          {place.filter(Boolean).map((part, i) => (
            <span key={part}>
              {i ? ' · ' : null}
              <bdi>{part}</bdi>
            </span>
          ))}
        </span>
        <span>
          <bdi dir="ltr">{address.phoneE164}</bdi>
        </span>
      </address>
      {confirming ? (
        <div role="group" aria-label={t('confirmDelete')} className={formStyles.actions}>
          <span>{t('confirmDelete')}</span>
          <button type="button" className={formStyles.linkButton} onClick={onDelete}>
            {t('delete')}
          </button>
          <button
            type="button"
            className={formStyles.linkButton}
            onClick={() => setConfirming(false)}
          >
            {t('keep')}
          </button>
        </div>
      ) : (
        <div className={formStyles.actions}>
          <button
            type="button"
            className={formStyles.linkButton}
            aria-label={t('editNamed', { name })}
            onClick={onEdit}
          >
            {t('edit')}
          </button>
          <button
            type="button"
            className={formStyles.linkButton}
            aria-label={t('deleteNamed', { name })}
            onClick={() => setConfirming(true)}
          >
            {t('delete')}
          </button>
        </div>
      )}
    </ClayCard>
  );
}
