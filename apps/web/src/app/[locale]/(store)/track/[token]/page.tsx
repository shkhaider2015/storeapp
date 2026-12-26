import { Patterns } from '@storeapp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { TrackedOrder } from '@/components/store/tracked-order';
import { type TrackedOrder as Tracked } from '@/features/orders/orders-api';
import { serverFetch } from '@/lib/api/server-fetch';

/** Read anew for every request: the token is a secret, and the status changes. */
const getOrder = cache(async (token: string): Promise<Tracked | null> => {
  if (!Patterns.LINK_TOKEN.test(token)) return null;
  return serverFetch(`/store/track/${token}`);
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.track');
  return {
    title: t('title'),
    robots: { index: false, follow: false },
    // The address is the key to this page.
    referrer: 'no-referrer',
  };
}

/** Anybody with the link sees this: no prices, no address, name and number masked. */
export default async function TrackedOrderPage({ params }: PageProps<'/[locale]/track/[token]'>) {
  const order = await getOrder((await params).token);
  if (!order) notFound();
  return <TrackedOrder order={order} />;
}
