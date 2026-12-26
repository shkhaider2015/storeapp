import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { OrderScreen } from '@/components/store/order-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.order');
  return { title: t('pageTitle'), robots: { index: false } };
}

export default async function AccountOrderPage({
  params,
}: PageProps<'/[locale]/account/orders/[orderNumber]'>) {
  return <OrderScreen orderNumber={decodeURIComponent((await params).orderNumber)} />;
}
