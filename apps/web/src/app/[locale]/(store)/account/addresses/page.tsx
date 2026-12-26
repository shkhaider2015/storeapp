import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AddressesScreen } from './addresses-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.account.addresses');
  return { title: t('title'), robots: { index: false } };
}

export default function AddressesPage() {
  return <AddressesScreen />;
}
