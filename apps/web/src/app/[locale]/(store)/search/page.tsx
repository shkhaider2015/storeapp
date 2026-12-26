import { type Locale } from '@storeapp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ProductListing } from '@/components/store/product-listing';
import { parseListingParams } from '@/features/storefront/listing-params';
import { getListing } from '@/features/storefront/server';
import { SEARCH_PATH } from '@/features/storefront/store-paths';
import styles from '../listing.module.scss';

type Props = PageProps<'/[locale]/search'>;

async function title({ params, searchParams }: Props): Promise<string> {
  const { locale } = await params;
  const { q } = parseListingParams(await searchParams);
  const t = await getTranslations({ locale: locale as Locale, namespace: 'store.search' });
  return q ? t('results', { q }) : t('all');
}

/** Search results are not for search engines; the products themselves are. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: await title(props), robots: { index: false, follow: true } };
}

/** Products matching a text, or every product without one. */
export default async function SearchPage(props: Props) {
  const params = parseListingParams(await props.searchParams);
  const list = await getListing(params);
  if (!list || (!list.items.length && params.page > 1)) notFound();
  return (
    <>
      <h1 className={styles.title}>{await title(props)}</h1>
      <ProductListing path={SEARCH_PATH} params={params} list={list} />
    </>
  );
}
