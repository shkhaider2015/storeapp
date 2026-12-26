import { ProductLimits, ProductSort, StorefrontLimits } from '@storeapp/shared';
import {
  isFiltered,
  listingApiQuery,
  listingSearch,
  pageLinks,
  parseListingParams,
  toggleValue,
  withFilter,
} from './listing-params';

const EMPTY = parseListingParams({});

describe('parseListingParams', () => {
  it('reads what listingSearch writes', () => {
    const params = {
      q: 'linen kurta',
      filters: { color: 'navy,red', volume: '50-100' },
      priceMin: 100_050,
      priceMax: null,
      inStock: true,
      sort: ProductSort.PRICE_ASC,
      page: 3,
    };
    const search = listingSearch(params);
    expect(search).toBe(
      '?q=linen+kurta&f_color=navy,red&f_volume=50-100&price=1000.50-&stock=1&sort=price_asc&page=3',
    );
    expect(parseListingParams(Object.fromEntries(new URLSearchParams(search)))).toEqual(params);
  });

  it('leaves out what the API would refuse', () => {
    expect(
      parseListingParams({
        q: '   ',
        'f_Bad Code': 'x',
        f_color: '',
        price: 'cheap-',
        stock: 'yes',
        sort: 'relevance',
        page: '-2',
        utm_source: 'mail',
      }),
    ).toEqual(EMPTY);
    expect(isFiltered(EMPTY)).toBe(false);
    expect(listingSearch(EMPTY)).toBe('');
  });

  it('takes the first of repeated values and keeps numbers in range', () => {
    const params = parseListingParams({
      f_color: ['navy', 'red'],
      price: '9999999999999-5',
      page: '99999',
      sort: 'nope',
    });
    expect(params).toEqual({
      ...EMPTY,
      filters: { color: 'navy' },
      priceMin: 500,
      priceMax: ProductLimits.PRICE_MAX,
      page: StorefrontLimits.PAGE_MAX,
    });
  });

  it('allows relevance only with a search text', () => {
    expect(parseListingParams({ sort: 'relevance', q: 'oud' }).sort).toBe('relevance');
    expect(parseListingParams({ sort: 'relevance' }).sort).toBeNull();
  });
});

describe('listingApiQuery', () => {
  it('names filters the way the API expects', () => {
    const query = listingApiQuery(
      { ...EMPTY, filters: { size: 'm', color: 'navy' }, priceMax: 5000, inStock: true },
      'shirts',
    );
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
      category: 'shirts',
      'filters[color]': 'navy',
      'filters[size]': 'm',
      priceMax: '5000',
      inStock: 'true',
      page: '1',
    });
  });
});

describe('changing filters', () => {
  it('toggles values and returns to the first page', () => {
    const red = toggleValue({ ...EMPTY, page: 4 }, 'color', 'red');
    expect(red).toEqual({ ...EMPTY, filters: { color: 'red' } });
    const both = toggleValue(red, 'color', 'navy');
    expect(both.filters).toEqual({ color: 'navy,red' });
    expect(toggleValue(toggleValue(both, 'color', 'red'), 'color', 'navy')).toEqual(EMPTY);
  });

  it('replaces and removes a range', () => {
    const range = withFilter(EMPTY, 'volume', '50-');
    expect(range.filters).toEqual({ volume: '50-' });
    expect(withFilter(range, 'volume', '')).toEqual(EMPTY);
  });
});

describe('pageLinks', () => {
  it.each([
    [1, 1, [1]],
    [1, 3, [1, 2, 3]],
    [4, 7, [1, 2, 3, 4, 5, 6, 7]],
    [5, 9, [1, null, 4, 5, 6, null, 9]],
    [9, 9, [1, null, 8, 9]],
  ])('page %i of %i', (page, pages, expected) => {
    expect(pageLinks(page, pages)).toEqual(expected);
  });
});
