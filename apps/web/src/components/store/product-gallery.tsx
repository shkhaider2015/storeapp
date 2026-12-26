'use client';

import { type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { MediaImage } from '@/components/common/media-image';
import { localText } from '@/features/catalog/localized';
import { type StoreImage } from '@/features/storefront/types';
import styles from './product-gallery.module.scss';

/** A product's pictures: a large one and, when there are more, buttons to choose from. */
export function ProductGallery({
  images,
  productName,
  selectedId,
  onSelect,
}: {
  images: readonly StoreImage[];
  /** Describes pictures that have no text of their own. */
  productName: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('store.product');
  const locale = useLocale() as Locale;
  const selected = images.find((image) => image.id === selectedId) ?? images[0];
  return (
    <div className={styles.gallery}>
      <div className={styles.main}>
        {selected ? (
          <MediaImage
            key={selected.id}
            image={selected}
            alt={localText(selected.altEn, selected.altUr, locale) ?? productName}
            fill
            preload={selected === images[0]}
            sizes="(min-width: 1024px) 34rem, 100vw"
          />
        ) : null}
      </div>
      {images.length > 1 ? (
        <ul className={styles.thumbs} aria-label={t('pictures')}>
          {images.map((image, i) => (
            <li key={image.id}>
              <button
                type="button"
                className={styles.thumb}
                aria-label={t('picture', { number: i + 1, total: images.length })}
                aria-current={image === selected ? 'true' : undefined}
                onClick={() => onSelect(image.id)}
              >
                <MediaImage image={image} alt="" fill sizes="80px" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
