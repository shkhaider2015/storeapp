import { ImagePurpose, ImageStatus } from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { type Image } from '@/features/media/images-api';
import { ImageUploadView } from './image-upload';

// One grey pixel, stretched: stories load nothing from the network.
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqGr4DwADqAHx0H9wJwAAAABJRU5ErkJggg==';

const image = (status: ImageStatus): Image => ({
  id: 'story',
  purpose: ImagePurpose.CATEGORY,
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

function Example({
  status,
  uploading,
  refused,
}: {
  status?: ImageStatus;
  uploading?: boolean;
  refused?: boolean;
}) {
  const t = useTranslations('errors');
  return (
    <ImageUploadView
      image={status ? image(status) : null}
      purpose={ImagePurpose.CATEGORY}
      uploading={uploading}
      error={refused ? t('IMAGE_TYPE_UNSUPPORTED') : undefined}
      onSelect={() => undefined}
      onRemove={() => undefined}
    />
  );
}

/** Preview, choose, replace and remove one image, with its processing state. */
const meta = preview.meta({
  title: 'Admin/ImageUpload',
  component: Example,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
});

export const Empty = meta.story();

export const Uploading = meta.story({ args: { uploading: true } });

export const Processing = meta.story({ args: { status: ImageStatus.PROCESSING } });

export const Ready = meta.story({ args: { status: ImageStatus.READY } });

export const Failed = meta.story({ args: { status: ImageStatus.FAILED } });

export const Refused = meta.story({ args: { refused: true } });
