import { Permission } from '../permissions/permissions';

/**
 * Image rules shared by the API, the worker and the web (docs/07-integrations.md §5):
 * what may be uploaded, which renditions are generated and which one to show.
 */

export const ImagePurpose = {
  /** Product and variant photos. */
  CATALOG: 'CATALOG',
  CATEGORY: 'CATEGORY',
  BANNER: 'BANNER',
  /** Logos and favicon. */
  BRAND: 'BRAND',
  /** Photos customers attach to a return request; always private. */
  RETURN_EVIDENCE: 'RETURN_EVIDENCE',
} as const;
export type ImagePurpose = (typeof ImagePurpose)[keyof typeof ImagePurpose];

export const ImageLimits = {
  BYTES_MAX: 10 * 1024 * 1024,
  /** Width and height, each. */
  SIDE_MAX: 6000,
  ALT_MAX: 200,
} as const;

/** Accepted uploads, recognised by their content and never by name or declared type. */
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

interface ImagePurposeRules {
  /** Staff permission needed to upload one; null = staff never upload it. */
  uploadPermission: Permission | null;
  /** Smallest allowed long side in pixels. */
  minLongSide: number;
  /** Smallest allowed width: renditions are made by width. */
  minWidth: number;
}

const CATALOG_MIN_LONG_SIDE = 600;
/** Wide enough for the `small` rendition, so a narrow portrait is not shown blurry. */
const PRODUCT_MIN_WIDTH = 480;

export const IMAGE_PURPOSE_RULES: Readonly<Record<ImagePurpose, ImagePurposeRules>> = {
  CATALOG: {
    uploadPermission: Permission.CATALOG_MANAGE,
    minLongSide: CATALOG_MIN_LONG_SIDE,
    minWidth: PRODUCT_MIN_WIDTH,
  },
  CATEGORY: {
    uploadPermission: Permission.CATALOG_MANAGE,
    minLongSide: CATALOG_MIN_LONG_SIDE,
    minWidth: 1,
  },
  BANNER: {
    uploadPermission: Permission.CONTENT_MANAGE,
    minLongSide: CATALOG_MIN_LONG_SIDE,
    minWidth: 1,
  },
  // Favicons are small.
  BRAND: { uploadPermission: Permission.SETTINGS_STORE, minLongSide: 1, minWidth: 1 },
  RETURN_EVIDENCE: { uploadPermission: null, minLongSide: 1, minWidth: 1 },
};

/** Purposes staff can upload through the admin endpoint. */
export const STAFF_IMAGE_PURPOSES = Object.values(ImagePurpose).filter(
  (purpose) => IMAGE_PURPOSE_RULES[purpose].uploadPermission !== null,
);

export const IMAGE_RENDITION_NAMES = ['thumb', 'small', 'medium', 'large'] as const;
export type ImageRenditionName = (typeof IMAGE_RENDITION_NAMES)[number];

export interface ImageRenditionSpec {
  name: ImageRenditionName;
  maxWidth: number;
  webpQuality: number;
  jpegQuality: number;
}

/** Narrowest first. */
export const IMAGE_RENDITIONS: readonly ImageRenditionSpec[] = [
  { name: 'thumb', maxWidth: 160, webpQuality: 70, jpegQuality: 72 },
  { name: 'small', maxWidth: 480, webpQuality: 75, jpegQuality: 78 },
  { name: 'medium', maxWidth: 960, webpQuality: 80, jpegQuality: 80 },
  { name: 'large', maxWidth: 1600, webpQuality: 82, jpegQuality: 82 },
];

/**
 * The renditions to generate for an original of this width. One that would need upscaling
 * is left out; `thumb` always exists (at the original's width when that is narrower).
 */
export function renditionsForWidth(originalWidth: number): ImageRenditionSpec[] {
  return IMAGE_RENDITIONS.filter(
    ({ name, maxWidth }) => name === 'thumb' || maxWidth <= originalWidth,
  );
}

/**
 * The rendition to load for a slot `width` pixels wide: the narrowest that fills it, or
 * the widest there is.
 */
export function pickRendition<T extends { width: number }>(
  renditions: readonly T[],
  width: number,
): T | undefined {
  const byWidth = [...renditions].sort((a, b) => a.width - b.width);
  return byWidth.find((r) => r.width >= width) ?? byWidth.at(-1);
}
