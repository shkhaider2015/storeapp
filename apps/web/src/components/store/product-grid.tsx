import { type StoreProductCard } from '@/features/storefront/types';
import { ProductCard } from './product-card';
import styles from './product-grid.module.scss';

export function ProductGrid({
  products,
  preloadCount = 0,
}: {
  products: readonly StoreProductCard[];
  /** How many pictures are in view when the page opens. */
  preloadCount?: number;
}) {
  return (
    <ul className={styles.grid}>
      {products.map((product, i) => (
        <li key={product.id}>
          <ProductCard product={product} preload={i < preloadCount} />
        </li>
      ))}
    </ul>
  );
}
