'use client';

import { AddressLimits, type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ClayButton, ClayCard } from '@/components/clay';
import { AddressCard } from '@/components/store/address-card';
import { ErrorNotice } from '@/components/store/error-notice';
import formStyles from '@/components/store/store-form.module.scss';
import {
  type Address,
  useAddressesQuery,
  useCustomerProfileQuery,
  useDeleteAddressMutation,
} from '@/features/account/account-api';
import { AddressForm } from './address-form';

/** Saved delivery addresses: add, change, delete and choose the default. */
export function AddressesScreen() {
  const t = useTranslations('store.account.addresses');
  const locale = useLocale() as Locale;
  const { data: customer } = useCustomerProfileQuery();
  const { data: addresses, error } = useAddressesQuery();
  const [remove, removal] = useDeleteAddressMutation();
  /** 'new', the address being changed, or null for the list. */
  const [editing, setEditing] = useState<Address | 'new' | null>(null);

  if (editing) {
    return (
      <ClayCard as="section" className={formStyles.card}>
        <h1 className={formStyles.title}>
          {editing === 'new' ? t('form.addTitle') : t('form.editTitle')}
        </h1>
        <AddressForm
          address={editing === 'new' ? null : editing}
          defaults={{ fullName: customer?.fullName ?? '', phoneE164: customer?.phoneE164 ?? '' }}
          first={!addresses?.length}
          onDone={() => setEditing(null)}
        />
      </ClayCard>
    );
  }
  const full = (addresses?.length ?? 0) >= AddressLimits.PER_CUSTOMER_MAX;
  return (
    <>
      <div className={formStyles.links}>
        <h1 className={formStyles.title}>{t('title')}</h1>
        <ClayButton onClick={() => setEditing('new')} disabled={!addresses || full}>
          {t('add')}
        </ClayButton>
      </div>
      <ErrorNotice error={error ?? removal.error} />
      {full ? (
        <p className={formStyles.lead}>{t('full', { max: AddressLimits.PER_CUSTOMER_MAX })}</p>
      ) : null}
      {addresses?.length === 0 ? <p className={formStyles.lead}>{t('empty')}</p> : null}
      {addresses?.map((address) => (
        <AddressCard
          key={address.id}
          address={address}
          locale={locale}
          onEdit={() => setEditing(address)}
          onDelete={() => remove(address.id)}
        />
      ))}
    </>
  );
}
