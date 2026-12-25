import { ImageStatus } from '@storeapp/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import preview from '../../../.storybook/preview';
import { ImagePicker } from './image-picker';
import { storyImage } from './story-image';

const IMAGES = [
  storyImage(ImageStatus.READY, 'first'),
  storyImage(ImageStatus.READY, 'second'),
  storyImage(ImageStatus.PROCESSING, 'third'),
];

function Example({ chosen }: { chosen: string[] }) {
  const t = useTranslations('admin.products.variants.imagePicker');
  const [value, setValue] = useState(chosen);
  return (
    <ImagePicker
      images={IMAGES}
      value={value}
      label={(number) => t('image', { number })}
      onChange={setValue}
    />
  );
}

/** Choose which of a product's images show a variant. */
const meta = preview.meta({
  title: 'Admin/ImagePicker',
  component: Example,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { chosen: [] },
});

export const NothingChosen = meta.story();

export const SomeChosen = meta.story({ args: { chosen: ['second'] } });
