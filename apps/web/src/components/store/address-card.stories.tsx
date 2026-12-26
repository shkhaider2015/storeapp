import { type Locale, Province } from '@storeapp/shared';
import { useLocale } from 'next-intl';
import preview from '../../../.storybook/preview';
import { type Address } from '@/features/account/account-api';
import { AddressCard } from './address-card';

const address: Address = {
  id: 'a1',
  label: null,
  fullName: 'Ayesha Khan',
  phoneE164: '+923001234567',
  city: { id: 'c1', nameEn: 'Lahore', nameUr: 'لاہور', province: Province.PUNJAB },
  area: 'Gulberg III',
  addressLine1: 'House 12, Street 4',
  addressLine2: null,
  landmark: null,
  postalCode: '54000',
  isDefault: true,
};

const meta = preview.meta({
  title: 'Store/AddressCard',
  component: AddressCard,
  tags: ['autodocs'],
  args: { address, locale: 'en', onEdit: () => undefined, onDelete: () => undefined },
  argTypes: { locale: { control: false } },
  render: function Render(args) {
    return <AddressCard {...args} locale={useLocale() as Locale} />;
  },
});

export const Default = meta.story();

export const NotDefault = meta.story({
  args: { address: { ...address, isDefault: false, area: null, postalCode: null } },
});
