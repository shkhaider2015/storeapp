import { Patterns } from '@storeapp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ReturnScreen } from './return-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.checkout.return');
  return { title: t('title'), robots: { index: false } };
}

/** Where the payment page sends the browser back to, whatever happened there. */
export default async function PaymentReturnPage({
  searchParams,
}: PageProps<'/[locale]/checkout/return'>) {
  const { order } = await searchParams;
  if (typeof order !== 'string' || !Patterns.ORDER_NUMBER.test(order)) notFound();
  return <ReturnScreen orderNumber={order} />;
}
