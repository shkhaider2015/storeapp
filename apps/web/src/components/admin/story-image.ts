import { ImagePurpose, ImageStatus } from '@storeapp/shared';
import { type Image } from '@/features/media/images-api';

// One grey pixel, stretched: stories load nothing from the network.
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqGr4DwADqAHx0H9wJwAAAABJRU5ErkJggg==';

/** An uploaded image for stories. */
export const storyImage = (status: ImageStatus, id = 'story'): Image => ({
  id,
  purpose: ImagePurpose.CATALOG,
  status,
  width: 1200,
  height: 1200,
  altEn: null,
  altUr: null,
  blurDataUrl: null,
  renditions:
    status === ImageStatus.READY
      ? [{ name: 'thumb', width: 160, height: 160, webpUrl: PIXEL, jpegUrl: PIXEL }]
      : [],
  createdAt: '2026-01-01T00:00:00.000Z',
});
