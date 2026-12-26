import { type StoreVariant } from './types';
import { chooseValue, initialVariant, valueState } from './variant-selection';

const variant = (sku: string, valueIds: string[], inStock = true): StoreVariant => ({
  id: sku,
  sku,
  price: 1000,
  compareAtPrice: null,
  inStock,
  valueIds,
  imageIds: [],
});

const navyM = variant('NAVY-M', ['navy', 'm'], false);
const navyL = variant('NAVY-L', ['navy', 'l']);
const redM = variant('RED-M', ['red', 'm']);
const redS = variant('RED-S', ['red', 's'], false);
const product = { variants: [navyM, navyL, redM, redS] };

describe('initialVariant', () => {
  it('takes the linked one, else the first in stock, else the first', () => {
    expect(initialVariant(product, 'RED-S')).toBe(redS);
    expect(initialVariant(product, 'GONE')).toBe(navyL);
    expect(initialVariant({ variants: [navyM, redS] })).toBe(navyM);
  });
});

describe('chooseValue', () => {
  it('keeps the other choices when the combination exists, even sold out', () => {
    expect(chooseValue(product, redM, 0, 'navy')).toBe(navyM);
  });

  it('otherwise moves to a combination that exists, preferably in stock', () => {
    expect(chooseValue(product, navyL, 0, 'red')).toBe(redM);
    expect(chooseValue(product, navyL, 1, 's')).toBe(redS);
  });
});

describe('valueState', () => {
  it('tells what a value leads to', () => {
    expect(valueState(product, redM, 1, 'm')).toBe('available');
    expect(valueState(product, redM, 1, 's')).toBe('soldOut');
    expect(valueState(product, redM, 1, 'l')).toBe('otherCombination');
  });
});
