import { HttpStatus } from '@nestjs/common';
import {
  ErrorCode,
  IMAGE_PURPOSE_RULES,
  IMAGE_RENDITIONS,
  ImageLimits,
  type ImageMimeType,
  type ImagePurpose,
  type ImageRenditionName,
  renditionsForWidth,
} from '@storeapp/shared';
import sharp from 'sharp';
import { DomainError } from '../../../core/http/domain-error';

const BLUR_WIDTH = 20;
const BLUR_QUALITY = 30;
const WHITE = { r: 255, g: 255, b: 255 };

/** `error`, not sharp's stricter default: phones write slightly irregular but usable files. */
const SHARP_OPTIONS: sharp.SharpOptions = {
  failOn: 'error',
  limitInputPixels: ImageLimits.SIDE_MAX ** 2,
};

/** The type of an image by its first bytes, whatever its name or declared type says. */
export function sniffImageMime(file: Buffer): ImageMimeType | null {
  if (file.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (file.subarray(0, 8).equals(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'))) return 'image/png';
  if (file.toString('latin1', 0, 4) === 'RIFF' && file.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

export interface ImageFileInfo {
  mime: ImageMimeType;
  /** As displayed, after applying the EXIF orientation. */
  width: number;
  height: number;
}

/** Checks an upload's type and dimensions. Reads only the header, so it is quick. */
export async function inspectImage(file: Buffer, purpose: ImagePurpose): Promise<ImageFileInfo> {
  const mime = sniffImageMime(file);
  if (!mime) throw unsupported('Upload a JPEG, PNG or WebP image');
  let size: { width: number; height: number };
  try {
    // The pixel limit is checked below, with a clearer error.
    const metadata = await sharp(file, { ...SHARP_OPTIONS, limitInputPixels: false }).metadata();
    size = metadata.autoOrient;
  } catch {
    throw unsupported('The image could not be read');
  }
  const { width, height } = size;
  const { minLongSide, minWidth } = IMAGE_PURPOSE_RULES[purpose];
  const longSide = Math.max(width, height);
  if (longSide > ImageLimits.SIDE_MAX || longSide < minLongSide || width < minWidth) {
    throw new DomainError(
      ErrorCode.IMAGE_DIMENSIONS_INVALID,
      `The long side must be ${minLongSide} to ${ImageLimits.SIDE_MAX} pixels and the width at least ${minWidth}`,
      HttpStatus.BAD_REQUEST,
      [{ field: 'file', message: `${width} x ${height}` }],
    );
  }
  return { mime, width, height };
}

export interface RenderedFile {
  body: Buffer;
  width: number;
  height: number;
}
export interface RenderedImage {
  renditions: { name: ImageRenditionName; webp: RenderedFile; jpeg: RenderedFile }[];
  blurDataUrl: string;
}

/** The original can't be decoded: trying again won't help. */
export class ImageDecodeError extends Error {
  constructor(cause: unknown) {
    super('The image could not be decoded', { cause });
    this.name = 'ImageDecodeError';
  }
}

/**
 * All renditions of an original, upright and never upscaled, plus a tiny blur placeholder.
 * sharp drops every kind of metadata (EXIF with GPS, XMP, ICC after converting to sRGB)
 * unless told to keep it.
 */
export async function renderImage(original: Buffer): Promise<RenderedImage> {
  try {
    const image = sharp(original, SHARP_OPTIONS);
    const { width } = (await image.metadata()).autoOrient;
    const upright = image.autoOrient();
    const resized = (maxWidth: number) =>
      upright.clone().resize({ width: maxWidth, withoutEnlargement: true });

    const renditions: RenderedImage['renditions'] = [];
    // One at a time: encoding is already multi-threaded, and this keeps memory flat.
    for (const spec of renditionsForWidth(width)) {
      const webp = await toFile(resized(spec.maxWidth).webp({ quality: spec.webpQuality }));
      const jpeg = await toFile(
        resized(spec.maxWidth)
          // JPEG has no transparency.
          .flatten({ background: WHITE })
          .jpeg({ quality: spec.jpegQuality, mozjpeg: true, progressive: true }),
      );
      renditions.push({ name: spec.name, webp, jpeg });
    }
    const blur = await toFile(resized(BLUR_WIDTH).webp({ quality: BLUR_QUALITY }));
    return {
      renditions,
      blurDataUrl: `data:image/webp;base64,${blur.body.toString('base64')}`,
    };
  } catch (err) {
    throw new ImageDecodeError(err);
  }
}

async function toFile(pipeline: sharp.Sharp): Promise<RenderedFile> {
  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  return { body: data, width: info.width, height: info.height };
}

function unsupported(message: string): DomainError {
  return new DomainError(ErrorCode.IMAGE_TYPE_UNSUPPORTED, message, HttpStatus.BAD_REQUEST, [
    { field: 'file', message },
  ]);
}

/** Rendition names, narrowest first (jsonb does not keep the order). */
export const RENDITION_ORDER = IMAGE_RENDITIONS.map((r) => r.name);
