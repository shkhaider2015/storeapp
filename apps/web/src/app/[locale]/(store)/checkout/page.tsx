import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CheckoutScreen } from './checkout-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.checkout');
  return { title: t('title'), robots: { index: false } };
}

export default function CheckoutPage() {
  return <CheckoutScreen />;
}
