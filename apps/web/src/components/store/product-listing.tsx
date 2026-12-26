import { useTranslations } from 'next-intl';
import { type ListingParams } from '@/features/storefront/listing-params';
import { type StoreProductList } from '@/features/storefront/types';
import { ListingView } from './listing-view';
import { Pagination } from './pagination';
import styles from './product-listing.module.scss';
import { ProductGrid } from './product-grid';

/** Products with their filters and pages; used by category pages and the search. */
export function ProductListing({
  path,
  params,
  list,
}: {
  /** The page, without locale and query. */
  path: string;
  params: ListingParams;
  list: StoreProductList;
}) {
  const t = useTranslations('store.listing');
  const { items, total, pageSize, facets } = list;
  return (
    <ListingView path={path} params={params} facets={facets} total={total}>
      {items.length ? (
        <>
          <h2 className={styles.heading}>{t('products')}</h2>
          <ProductGrid products={items} preloadCount={2} />
        </>
      ) : (
        <p className={styles.empty}>{t('empty')}</p>
      )}
      <Pagination path={path} params={params} pages={Math.ceil(total / pageSize)} />
    </ListingView>
  );
}
