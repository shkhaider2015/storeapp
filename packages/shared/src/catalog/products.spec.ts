import { ProductLimits } from '../constants/limits';
import { Patterns } from '../constants/regex';
import { ProductStatus } from '../enums/statuses';
import {
  combinationCount,
  combinationKey,
  isProductDeletable,
  isUrduComplete,
  ProductIssueCode,
  productIssues,
  type ProductReadiness,
  suggestSku,
  variantCombinations,
} from './products';

describe('variantCombinations', () => {
  const colour = { attributeId: 'colour', valueIds: ['red', 'blue'] };
  const size = { attributeId: 'size', valueIds: ['s', 'm', 'l'] };
  const ids = (axes: Parameters<typeof variantCombinations>[0]) =>
    variantCombinations(axes).map((row) => row.map((v) => v.valueId).join('/'));

  it('combines every value, the first axis varying slowest', () => {
    expect(ids([colour, size])).toEqual(['red/s', 'red/m', 'red/l', 'blue/s', 'blue/m', 'blue/l']);
  });

  it('makes one empty combination without axes, and none when an axis has no values', () => {
    expect(variantCombinations([])).toEqual([[]]);
    expect(variantCombinations([colour, { attributeId: 'size', valueIds: [] }])).toEqual([]);
  });

  it.each([[[]], [[colour]], [[colour, size]], [[{ ...colour, valueIds: [] }, size]]])(
    'counts without building them',
    (axes) => {
      expect(combinationCount(axes)).toBe(variantCombinations(axes).length);
    },
  );
});

describe('combinationKey', () => {
  it('ignores the order of the values', () => {
    expect(combinationKey(['b', 'a'])).toBe(combinationKey(['a', 'b']));
    expect(combinationKey(['a', 'b'])).not.toBe(combinationKey(['a', 'c']));
    expect(combinationKey([])).toBe('');
  });

  it('leaves its input alone', () => {
    const input = ['b', 'a'];
    combinationKey(input);
    expect(input).toEqual(['b', 'a']);
  });
});

describe('suggestSku', () => {
  it.each([
    ['linen-kurta', ['navy', 'm'], 'LINEN-KURTA-NAVY-M'],
    ['oud', [], 'OUD'],
    ['oud-royal', ['2_5'], 'OUD-ROYAL-2_5'],
  ])('%s + %j', (slug, codes, expected) => {
    expect(suggestSku(slug, codes, ProductLimits.SKU_MAX)).toBe(expected);
  });

  it('shortens the name, never the values, and stays a valid SKU', () => {
    const sku = suggestSku(`${'long-'.repeat(19)}name`, ['navy-blue', 'xl'], ProductLimits.SKU_MAX);
    expect(sku.length).toBeLessThanOrEqual(ProductLimits.SKU_MAX);
    expect(sku.endsWith('-NAVY-BLUE-XL')).toBe(true);
    expect(sku).toMatch(Patterns.SKU);
  });
});

describe('productIssues', () => {
  const ready: ProductReadiness = {
    product: { nameEn: 'Kurta', nameUr: 'کرتا' },
    requiredSpecificationIds: ['fabric'],
    requiredAxisIds: ['size'],
    specifications: [{ attributeId: 'fabric', textEn: null, textUr: null }],
    axisIds: ['size'],
    activeVariantCount: 1,
  };

  it('is empty when the product is ready', () => {
    expect(productIssues(ready)).toEqual([]);
  });

  it.each<[string, Partial<ProductReadiness>, object, boolean]>([
    [
      'Urdu name',
      { product: { nameEn: 'Kurta', nameUr: null } },
      { code: ProductIssueCode.URDU_REQUIRED, field: 'nameUr' },
      false,
    ],
    [
      'Urdu for filled English text',
      { product: { nameEn: 'Kurta', nameUr: 'کرتا', descriptionEn: 'Soft' } },
      { code: ProductIssueCode.URDU_REQUIRED, field: 'descriptionUr' },
      false,
    ],
    [
      'required specification',
      { specifications: [] },
      { code: ProductIssueCode.SPECIFICATION_REQUIRED, attributeId: 'fabric' },
      true,
    ],
    [
      'Urdu specification text',
      { specifications: [{ attributeId: 'fabric', textEn: 'Linen', textUr: null }] },
      { code: ProductIssueCode.SPECIFICATION_URDU_REQUIRED, attributeId: 'fabric' },
      false,
    ],
    [
      'required axis',
      { axisIds: [] },
      { code: ProductIssueCode.AXIS_REQUIRED, attributeId: 'size' },
      true,
    ],
    [
      'active variant',
      { activeVariantCount: 0 },
      { code: ProductIssueCode.ACTIVE_VARIANT_REQUIRED },
      true,
    ],
  ])('reports a missing %s', (_name, change, issue, urduComplete) => {
    const issues = productIssues({ ...ready, ...change });
    expect(issues).toEqual([expect.objectContaining(issue)]);
    expect(isUrduComplete(issues)).toBe(urduComplete);
  });
});

it('only products customers cannot see may be deleted', () => {
  expect(Object.values(ProductStatus).filter(isProductDeletable)).toEqual([
    ProductStatus.DRAFT,
    ProductStatus.ARCHIVED,
  ]);
});
