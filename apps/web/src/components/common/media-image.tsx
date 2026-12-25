'use client';

import { type Schema } from '@storeapp/api-client';
import { pickRendition } from '@storeapp/shared';
import NextImage, { type ImageProps } from 'next/image';

/**
 * An uploaded image through next/image, using the sizes the API generated instead of the
 * Next.js optimizer. Renders nothing until the image is READY. Always set `sizes` to the
 * width it takes on the page, and `preload` only on the main product image.
 */
export function MediaImage({
  image,
  alt,
  ...props
}: {
  image: Pick<Schema<'ImageDto'>, 'id' | 'renditions' | 'blurDataUrl'>;
  /** In the page's language; '' when the text next to it already says the same. */
  alt: string;
  sizes: string;
} & Omit<ImageProps, 'src' | 'alt' | 'loader' | 'placeholder' | 'blurDataURL' | 'sizes'>) {
  const largest = image.renditions.at(-1);
  if (!largest) return null;
  return (
    <NextImage
      width={props.fill ? undefined : largest.width}
      height={props.fill ? undefined : largest.height}
      {...props}
      src={image.id}
      alt={alt}
      loader={({ width }) => pickRendition(image.renditions, width)!.webpUrl}
      placeholder={image.blurDataUrl ? 'blur' : 'empty'}
      blurDataURL={image.blurDataUrl ?? undefined}
    />
  );
}
