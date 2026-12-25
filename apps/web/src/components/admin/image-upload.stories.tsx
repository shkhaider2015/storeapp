import { ImagePurpose, ImageStatus } from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { ImageUploadView } from './image-upload';
import { storyImage } from './story-image';

function Example({
  status,
  uploading,
  refused,
  purpose = ImagePurpose.CATEGORY,
}: {
  status?: ImageStatus;
  uploading?: boolean;
  refused?: boolean;
  purpose?: ImagePurpose;
}) {
  const t = useTranslations('errors');
  return (
    <ImageUploadView
      image={status ? storyImage(status) : null}
      purpose={purpose}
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

/** Product photos also have a smallest width. */
export const ProductPhoto = meta.story({ args: { purpose: ImagePurpose.CATALOG } });
