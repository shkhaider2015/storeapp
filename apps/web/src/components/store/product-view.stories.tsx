import preview from '../../../.storybook/preview';
import { ProductView } from './product-view';
import { storyProduct } from './story-data';

/** Gallery, price and choices together: the picture and price follow the chosen variant. */
const meta = preview.meta({
  title: 'Store/ProductView',
  component: ProductView,
  tags: ['autodocs'],
  args: { product: storyProduct },
});

export const Default = meta.story();

export const SoldOutVariant = meta.story({ args: { initialSku: 'KURTA-NAVY-L' } });

export const WithoutChoices = meta.story({
  args: {
    product: {
      ...storyProduct,
      axes: [],
      images: storyProduct.images.slice(0, 1),
      variants: [{ ...storyProduct.variants[0]!, valueIds: [] }],
    },
  },
});
