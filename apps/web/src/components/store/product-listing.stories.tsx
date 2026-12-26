import preview from '../../../.storybook/preview';
import { parseListingParams } from '@/features/storefront/listing-params';
import { ProductListing } from './product-listing';
import { storyList } from './story-data';

/** ListingView (filters, order, chosen filters) around products and pages. */
const meta = preview.meta({
  title: 'Store/ProductListing',
  component: ProductListing,
  tags: ['autodocs'],
  args: { path: '/c/clothing', params: parseListingParams({ page: '2' }), list: storyList },
});

export const Default = meta.story();

export const Filtered = meta.story({
  args: {
    params: parseListingParams({
      f_color: 'navy',
      f_volume: '50-',
      price: '1000-5000',
      stock: '1',
    }),
  },
});

export const Empty = meta.story({
  args: {
    params: parseListingParams({ q: 'umbrella' }),
    list: {
      ...storyList,
      items: [],
      total: 0,
      facets: { inStock: 0, price: null, attributes: [] },
    },
  },
});
