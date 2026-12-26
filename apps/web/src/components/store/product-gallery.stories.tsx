import { type Locale } from '@storeapp/shared';
import { useLocale } from 'next-intl';
import { useState } from 'react';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { localName } from '@/features/catalog/localized';
import { ProductGallery } from './product-gallery';
import { storyProduct } from './story-data';

const meta = preview.meta({
  title: 'Store/ProductGallery',
  component: ProductGallery,
  tags: ['autodocs'],
  args: {
    images: storyProduct.images,
    productName: '',
    selectedId: null,
    onSelect: () => undefined,
  },
  render: function Render(args) {
    const [selectedId, onSelect] = useState(args.selectedId);
    const productName = localName(storyProduct, useLocale() as Locale);
    return (
      <div className={layout.narrow}>
        <ProductGallery {...args} {...{ selectedId, onSelect, productName }} />
      </div>
    );
  },
});

export const Default = meta.story();

export const OnePicture = meta.story({ args: { images: storyProduct.images.slice(0, 1) } });

export const NoPictures = meta.story({ args: { images: [] } });
