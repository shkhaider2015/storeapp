'use client';

import { PictureOutlined } from '@ant-design/icons';
import { MediaImage } from '@/components/common/media-image';
import { type Image, isProcessing, useProcessedImage } from '@/features/media/images-api';
import styles from './image-thumb.module.scss';

/** A small square preview; a placeholder while there is no image or it isn't ready. */
export function ImageThumbView({
  image,
  alt,
  size = 'small',
}: {
  image: Image | null;
  alt: string;
  size?: 'small' | 'large';
}) {
  return (
    <span className={`${styles.thumb} ${styles[size]}`}>
      {image?.renditions.length ? (
        <MediaImage image={image} alt={alt} fill sizes={size === 'small' ? '40px' : '120px'} />
      ) : (
        <PictureOutlined
          aria-hidden
          className={image && isProcessing(image) ? styles.pending : undefined}
        />
      )}
    </span>
  );
}

/** The same, following the image while it is being processed. */
export function ImageThumb({ image, alt }: { image: Image | null; alt: string }) {
  return <ImageThumbView image={useProcessedImage(image)} alt={alt} />;
}
