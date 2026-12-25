import { ErrorCode, ImagePurpose } from '@storeapp/shared';
import sharp from 'sharp';
import { ImageDecodeError, inspectImage, renderImage, sniffImageMime } from './image-file';

const RED = { r: 220, g: 30, b: 30 };
const BLUE = { r: 30, g: 30, b: 220 };

const solid = (width: number, height: number, background: sharp.Color = RED) =>
  sharp({ create: { width, height, channels: 3, background } });

/** Stored lying on its side: left half red, right half blue, EXIF "turn 90° clockwise". */
async function rotatedJpeg(width = 2000, height = 1000): Promise<Buffer> {
  const right = await solid(width / 2, height, BLUE)
    .png()
    .toBuffer();
  return solid(width, height)
    .composite([{ input: right, left: width / 2, top: 0 }])
    .withExif({ IFD0: { Make: 'SecretCam', Copyright: 'Somebody' } })
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 95 })
    .toBuffer();
}

const pixel = async (image: Buffer, left: number, top: number) => {
  const { data } = await sharp(image)
    .extract({ left, top, width: 1, height: 1 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { r: data[0]!, b: data[2]! };
};

describe('sniffImageMime', () => {
  it('recognises JPEG, PNG and WebP by content', async () => {
    const image = solid(10, 10);
    expect(sniffImageMime(await image.clone().jpeg().toBuffer())).toBe('image/jpeg');
    expect(sniffImageMime(await image.clone().png().toBuffer())).toBe('image/png');
    expect(sniffImageMime(await image.clone().webp().toBuffer())).toBe('image/webp');
  });

  it('refuses everything else', async () => {
    expect(sniffImageMime(await solid(10, 10).gif().toBuffer())).toBeNull();
    expect(sniffImageMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImageMime(Buffer.from('RIFF0000WAVEfmt '))).toBeNull();
    expect(sniffImageMime(Buffer.alloc(0))).toBeNull();
  });
});

describe('inspectImage', () => {
  it('reports the size as displayed, not as stored', async () => {
    expect(await inspectImage(await rotatedJpeg(), ImagePurpose.CATALOG)).toEqual({
      mime: 'image/jpeg',
      width: 1000,
      height: 2000,
    });
  });

  it.each([
    [599, 400, ImagePurpose.CATALOG, false],
    [600, 100, ImagePurpose.CATALOG, true],
    // Tall and narrow: no rendition wider than a thumbnail could be made of it.
    [479, 1200, ImagePurpose.CATALOG, false],
    [480, 1200, ImagePurpose.CATALOG, true],
    [100, 600, ImagePurpose.CATEGORY, true],
    [32, 32, ImagePurpose.BRAND, true],
    [6000, 10, ImagePurpose.CATALOG, true],
    [6001, 10, ImagePurpose.CATALOG, false],
    [10, 6001, ImagePurpose.BRAND, false],
  ])('%i x %i for %s: accepted = %s', async (width, height, purpose, accepted) => {
    const result = inspectImage(await solid(width, height).png().toBuffer(), purpose);
    if (accepted) await expect(result).resolves.toMatchObject({ width, height });
    else await expect(result).rejects.toMatchObject({ code: ErrorCode.IMAGE_DIMENSIONS_INVALID });
  });

  it('refuses a file that only starts like an image', async () => {
    const fake = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('not an image')]);
    await expect(inspectImage(fake, ImagePurpose.CATALOG)).rejects.toMatchObject({
      code: ErrorCode.IMAGE_TYPE_UNSUPPORTED,
    });
  });
});

describe('renderImage', () => {
  it('turns an EXIF-rotated JPEG upright and removes its metadata', async () => {
    const original = await rotatedJpeg();
    expect((await sharp(original).metadata()).exif?.includes('SecretCam')).toBe(true);

    const { renditions, blurDataUrl } = await renderImage(original);
    expect(renditions.map((r) => [r.name, r.webp.width, r.webp.height])).toEqual([
      ['thumb', 160, 320],
      ['small', 480, 960],
      ['medium', 960, 1920],
    ]);
    for (const { webp, jpeg } of renditions) {
      for (const [file, format] of [
        [webp, 'webp'],
        [jpeg, 'jpeg'],
      ] as const) {
        const metadata = await sharp(file.body).metadata();
        expect(metadata).toMatchObject({ format, width: file.width, height: file.height });
        for (const key of ['exif', 'xmp', 'iptc', 'icc', 'orientation'] as const) {
          expect(metadata[key]).toBeUndefined();
        }
        // Turned clockwise, the left (red) half is on top.
        const top = await pixel(file.body, file.width / 2, 10);
        const bottom = await pixel(file.body, file.width / 2, file.height - 10);
        expect(top.r).toBeGreaterThan(top.b);
        expect(bottom.b).toBeGreaterThan(bottom.r);
      }
    }
    expect(blurDataUrl).toMatch(/^data:image\/webp;base64,/);
    expect(blurDataUrl.length).toBeLessThan(1000);
  });

  it('never upscales', async () => {
    const small = await renderImage(await solid(700, 500).png().toBuffer());
    expect(small.renditions.map((r) => r.webp.width)).toEqual([160, 480]);
    const icon = await renderImage(await solid(64, 64).png().toBuffer());
    expect(icon.renditions.map((r) => [r.name, r.webp.width])).toEqual([['thumb', 64]]);
  });

  it('keeps transparency in WebP and puts JPEG on white', async () => {
    const clear = sharp({
      create: { width: 600, height: 600, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    });
    const [thumb] = (await renderImage(await clear.png().toBuffer())).renditions;
    expect((await sharp(thumb!.webp.body).metadata()).hasAlpha).toBe(true);
    expect((await pixel(thumb!.jpeg.body, 5, 5)).r).toBeGreaterThan(250);
  });

  it('reports a damaged file as undecodable', async () => {
    const jpeg = await rotatedJpeg();
    await expect(renderImage(jpeg.subarray(0, jpeg.length / 3))).rejects.toBeInstanceOf(
      ImageDecodeError,
    );
  });
});
