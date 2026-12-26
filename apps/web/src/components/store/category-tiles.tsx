import { type Locale } from '@storeapp/shared';
import { useLocale } from 'next-intl';
import { MediaImage } from '@/components/common/media-image';
import { localName } from '@/features/catalog/localized';
import { categoryPath } from '@/features/storefront/store-paths';
import { type StoreCategory } from '@/features/storefront/types';
import { Link } from '@/i18n/navigation';
import styles from './category-tiles.module.scss';

/** Links to categories, with their pictures where they have one. */
export function CategoryTiles({
  categories,
  label,
}: {
  categories: readonly StoreCategory[];
  /** Names the list for screen readers. */
  label: string;
}) {
  const locale = useLocale() as Locale;
  return (
    <ul className={styles.tiles} aria-label={label}>
      {categories.map((category) => (
        <li key={category.id}>
          <Link href={categoryPath(category.slug)} className={styles.tile}>
            {category.image?.renditions.length ? (
              <span className={styles.picture}>
                <MediaImage image={category.image} alt="" fill sizes="64px" />
              </span>
            ) : null}
            {localName(category, locale)}
          </Link>
        </li>
      ))}
    </ul>
  );
}
