import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { parseListingParams } from '@/features/storefront/listing-params';
import { OrdersScreen } from './orders-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.account.orders');
  return { title: t('title'), robots: { index: false } };
}

export default async function OrdersPage({ searchParams }: PageProps<'/[locale]/account/orders'>) {
  return <OrdersScreen params={parseListingParams(await searchParams)} />;
}
