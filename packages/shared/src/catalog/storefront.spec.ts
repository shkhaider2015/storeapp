import { numericValueIdentity } from './catalog';
import {
  formatNumberRange,
  isWebCacheTag,
  numberFromValueCode,
  parseNumberRange,
  WebCacheTag,
} from './storefront';

describe('number ranges', () => {
  it.each([
    ['50-100', { min: 50, max: 100 }],
    ['50-', { min: 50, max: null }],
    ['-2.5', { min: null, max: 2.5 }],
    ['7-7', { min: 7, max: 7 }],
  ])('reads %s and writes it back', (text, range) => {
    expect(parseNumberRange(text)).toEqual(range);
    expect(formatNumberRange(range)).toBe(text);
  });

  it.each(['', '-', '50', '100-50', 'a-b', '1-2-3', '1e3-', '--5'])('refuses "%s"', (text) => {
    expect(parseNumberRange(text)).toBeNull();
  });
});

describe('numberFromValueCode', () => {
  it.each([50, 2.5, 0.125])('undoes the code of %s', (value) => {
    expect(numberFromValueCode(numericValueIdentity(value).code)).toBe(value);
  });

  it.each(['', 'navy', '2_', '_5', '1_2_3', '2.5'])('refuses "%s"', (code) => {
    expect(numberFromValueCode(code)).toBeNull();
  });
});

describe('isWebCacheTag', () => {
  it('accepts our tags only', () => {
    expect(Object.values(WebCacheTag).every(isWebCacheTag)).toBe(true);
    expect(['', 'PRODUCTS', 'other', null, 5].some(isWebCacheTag)).toBe(false);
  });
});
