'use client';

import { type Schema } from '@storeapp/api-client';
import { type Locale } from '@storeapp/shared';
import { useLocale } from 'next-intl';
import { localText } from '@/features/catalog/localized';
import styles from './address-card.module.scss';

/** Where an order goes, as it was when it was placed. */
export function OrderAddress({ address }: { address: Schema<'OrderAddressDto'> }) {
  const locale = useLocale() as Locale;
  const city = localText(address.cityEn, address.cityUr, locale);
  const place = [address.area, city, address.postalCode].filter(Boolean);
  return (
    <address className={styles.lines}>
      <bdi>{address.fullName}</bdi>
      <bdi>{address.addressLine1}</bdi>
      {address.addressLine2 ? <bdi>{address.addressLine2}</bdi> : null}
      {address.landmark ? <bdi>{address.landmark}</bdi> : null}
      <span>
        {place.map((part, i) => (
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
  );
}
