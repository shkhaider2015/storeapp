import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { MediaImage } from './media-image';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqGr4DwADqAHx0H9wJwAAAABJRU5ErkJggg==';

function Example({ blur }: { blur: boolean }) {
  const t = useTranslations('admin.imageUpload');
  return (
    <MediaImage
      image={{
        id: 'story',
        blurDataUrl: blur ? PIXEL : null,
        renditions: [{ name: 'small', width: 480, height: 320, webpUrl: PIXEL, jpegUrl: PIXEL }],
      }}
      alt={t('preview')}
      sizes="480px"
    />
  );
}

/** An uploaded image: next/image choosing among the sizes the API generated. */
const meta = preview.meta({
  title: 'Common/MediaImage',
  component: Example,
  tags: ['autodocs'],
  args: { blur: false },
});

export const Default = meta.story();

export const WithBlurPlaceholder = meta.story({ args: { blur: true } });
