import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { CartScreen } from './cart-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.cart');
  return { title: t('title'), robots: { index: false } };
}

export default function CartPage() {
  return <CartScreen />;
}
