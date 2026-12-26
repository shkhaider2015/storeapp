import { useState } from 'react';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { parseListingParams } from '@/features/storefront/listing-params';
import { FilterPanel } from './filter-panel';
import { storyFacets } from './story-data';

/** Swatches, checkboxes and ranges: whichever the category's attributes ask for. */
const meta = preview.meta({
  title: 'Store/FilterPanel',
  component: FilterPanel,
  tags: ['autodocs'],
  args: {
    facets: storyFacets,
    params: parseListingParams({ f_color: 'navy' }),
    onChange: () => undefined,
  },
  render: function Render(args) {
    const [params, setParams] = useState(args.params);
    return (
      <div className={layout.narrow}>
        <FilterPanel facets={args.facets} params={params} onChange={setParams} />
      </div>
    );
  },
});

export const Default = meta.story();

/** Nothing matches: only what can be taken back is left. */
export const NothingFound = meta.story({
  args: {
    facets: { inStock: 0, price: null, attributes: [] },
    params: parseListingParams({ stock: '1' }),
  },
});
