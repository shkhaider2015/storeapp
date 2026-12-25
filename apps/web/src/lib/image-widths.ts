import { IMAGE_RENDITIONS } from '@storeapp/shared';

const widths = IMAGE_RENDITIONS.map((r) => r.maxWidth);

/**
 * The widths next/image may ask for, for next.config.ts: exactly the ones the API generates,
 * so a srcset never lists a size that doesn't exist.
 */
export const IMAGE_SIZES = widths.slice(0, 2);
export const DEVICE_SIZES = widths.slice(2);
