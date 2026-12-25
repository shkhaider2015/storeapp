import { Patterns } from '../constants/regex';
import {
  ATTRIBUTE_TYPE_RULES,
  AttributeRole,
  AttributeType,
  CATEGORY_BILINGUAL_FIELDS,
  FilterDisplay,
  missingUrduFields,
  numericValueIdentity,
  slugify,
} from './catalog';

describe('missingUrduFields', () => {
  it.each([
    ['name missing', { nameEn: 'Shirts', nameUr: null }, ['nameUr']],
    ['name blank', { nameEn: 'Shirts', nameUr: '  ' }, ['nameUr']],
    ['name filled', { nameEn: 'Shirts', nameUr: 'قمیضیں' }, []],
    [
      'optional text needs Urdu once English is filled',
      { nameEn: 'Shirts', nameUr: 'قمیضیں', descriptionEn: 'Cotton', seoTitleEn: '' },
      ['descriptionUr'],
    ],
  ])('%s', (_name, record, expected) => {
    expect(missingUrduFields(record, CATEGORY_BILINGUAL_FIELDS)).toEqual(expected);
  });
});

describe('slugify', () => {
  it.each([
    ["Men's Shirts", 'mens-shirts'],
    ['Men\u2019s Shirts', 'mens-shirts'],
    ['  Eau de  Parfum! ', 'eau-de-parfum'],
    ['Café & Crème', 'cafe-creme'],
    ['قمیض', ''],
  ])('%s → %s', (text, slug) => {
    expect(slugify(text)).toBe(slug);
    if (slug) expect(slug).toMatch(Patterns.SLUG);
  });

  it('can join with underscores, for codes', () => {
    expect(slugify('Bottle Type', '_')).toBe('bottle_type');
  });
});

describe('numericValueIdentity', () => {
  it.each([
    [50, '50', '50'],
    [2.5, '2_5', '2.5'],
    [0.125, '0_125', '0.125'],
  ])('%d → %s', (value, code, label) => {
    expect(numericValueIdentity(value)).toEqual({ code, label });
    expect(code).toMatch(Patterns.ATTRIBUTE_VALUE_CODE);
  });
});

describe('attribute type rules', () => {
  it('free text is specification only and never a filter', () => {
    expect(ATTRIBUTE_TYPE_RULES[AttributeType.TEXT]).toMatchObject({
      roles: [AttributeRole.SPECIFICATION],
      filterDisplays: [FilterDisplay.NONE],
      hasValues: false,
    });
  });

  it('every type can be left out of the filters', () => {
    for (const rules of Object.values(ATTRIBUTE_TYPE_RULES)) {
      expect(rules.filterDisplays).toContain(FilterDisplay.NONE);
    }
  });
});
