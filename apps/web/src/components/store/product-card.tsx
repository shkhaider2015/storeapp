import { type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { MediaImage } from '@/components/common/media-image';
import { localName } from '@/features/catalog/localized';
import { productPath } from '@/features/storefront/store-paths';
import { type StoreProductCard } from '@/features/storefront/types';
import { Link } from '@/i18n/navigation';
import { Price } from './price';
import styles from './product-card.module.scss';

/** One product in a grid. The whole card opens it; the link is only its name. */
export function ProductCard({
  product,
  preload = false,
}: {
  product: StoreProductCard;
  /** For the first cards of a page, which are in view at once. */
  preload?: boolean;
}) {
  const t = useTranslations('store.product');
  const locale = useLocale() as Locale;
  const { image, inStock, minPrice, maxPrice, compareAtPrice } = product;
  return (
    <article className={styles.card}>
      <div className={styles.picture}>
        {image?.renditions.length ? (
          <MediaImage
            image={image}
            alt=""
            fill
            preload={preload}
            sizes="(min-width: 1024px) 17rem, (min-width: 768px) 33vw, 50vw"
          />
        ) : null}
        {inStock ? null : <span className={styles.soldOut}>{t('soldOut')}</span>}
      </div>
      <div className={styles.text}>
        <h3 className={styles.name}>
          <Link href={productPath(product.slug)} className={styles.link}>
            {localName(product, locale)}
          </Link>
        </h3>
        <Price min={minPrice} max={maxPrice} compareAt={compareAtPrice} />
      </div>
    </article>
  );
}
