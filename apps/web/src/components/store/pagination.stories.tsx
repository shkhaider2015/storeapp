import preview from '../../../.storybook/preview';
import { parseListingParams } from '@/features/storefront/listing-params';
import { Pagination } from './pagination';

const meta = preview.meta({
  title: 'Store/Pagination',
  component: Pagination,
  tags: ['autodocs'],
  args: { path: '/c/clothing', params: parseListingParams({ page: '5' }), pages: 12 },
});

export const Middle = meta.story();

export const First = meta.story({ args: { params: parseListingParams({}), pages: 3 } });
