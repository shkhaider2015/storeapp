import { AttributeRole } from '@storeapp/shared';
import { type CategoryAttributes } from './catalog-api';
import {
  combinationLabel,
  combinationRows,
  effectiveAttributes,
  toBulkBody,
  toCombinations,
  toSpecifications,
  toVariantBody,
} from './product-form';
import { type CombinationPreview } from './products-api';

const value = (attributeId: string, valueId: string, labelEn: string, labelUr: string | null) => ({
  attributeId,
  valueId,
  labelEn,
  labelUr,
  colorHex: null,
});
const NAVY = value('colour', 'navy', 'Navy', 'نیلا');
const SMALL = value('size', 's', 'S', null);

describe('effectiveAttributes', () => {
  const assignment = (id: string, role: AttributeRole, isRequired = false) => ({
    attribute: { id },
    role,
    isRequired,
  });
  const { VARIANT, SPECIFICATION } = AttributeRole;
  const assignments = {
    inherited: [assignment('size', VARIANT), assignment('fabric', SPECIFICATION)],
    own: [assignment('fit', SPECIFICATION), assignment('fabric', SPECIFICATION, true)],
  } as unknown as CategoryAttributes;

  it('takes the nearest assignment, in the place of the inherited one', () => {
    const result = effectiveAttributes(assignments, SPECIFICATION);
    expect(result.map((a) => [a.attribute.id, a.isRequired])).toEqual([
      ['fabric', true],
      ['fit', false],
    ]);
  });

  it('separates choices from specifications', () => {
    expect(effectiveAttributes(assignments, VARIANT).map((a) => a.attribute.id)).toEqual(['size']);
  });
});

describe('combinationLabel', () => {
  it('joins the values in the page language, with the unit of the attribute', () => {
    const axes = [
      { id: 'colour', unit: null },
      { id: 'volume', unit: 'ml' },
    ];
    const values = [NAVY, value('volume', '50', '50', null)];
    expect(combinationLabel(values, axes, 'en')).toBe('Navy / 50 ml');
    expect(combinationLabel(values, axes, 'ur')).toBe('نیلا / 50 ml');
    expect(combinationLabel([], [], 'en')).toBe('');
  });
});

describe('variant requests', () => {
  it('sends rupees as paisa and empty fields as null', () => {
    expect(
      toVariantBody({
        sku: ' kurta-s ',
        barcode: '',
        price: '1,250.50',
        compareAtPrice: '',
        weightGrams: 300,
        lowStockThreshold: null,
      }),
    ).toEqual({
      sku: 'KURTA-S',
      barcode: null,
      price: 125_050,
      compareAtPrice: null,
      weightGrams: 300,
      lowStockThreshold: null,
    });
  });

  it('a bulk change holds only what was filled in', () => {
    const empty = {
      price: '',
      removeOldPrice: false,
      compareAtPrice: '',
      weightGrams: null,
      lowStockThreshold: null,
    };
    expect(toBulkBody(empty)).toEqual({});
    expect(toBulkBody({ ...empty, price: '99', lowStockThreshold: 0 })).toEqual({
      price: 9_900,
      lowStockThreshold: 0,
    });
    expect(toBulkBody({ ...empty, removeOldPrice: true })).toEqual({ compareAtPrice: null });
  });
});

describe('combinations', () => {
  const preview: CombinationPreview[] = [
    { values: [NAVY], sku: 'KURTA-NAVY', existingVariantId: 'variant' },
    { values: [SMALL], sku: 'KURTA-S', existingVariantId: null },
  ];

  it('starts with the ones that do not exist yet ticked', () => {
    expect(combinationRows(preview).map((row) => row.include)).toEqual([false, true]);
  });

  it('sends the ticked rows and remembers where each came from', () => {
    const rows = combinationRows(preview).map((row) => ({ ...row, price: '500', stock: 3 }));
    expect(toCombinations(preview, rows)).toEqual({
      rowIndexes: [1],
      combinations: [
        {
          valueIds: ['s'],
          sku: 'KURTA-S',
          price: 50_000,
          compareAtPrice: null,
          weightGrams: null,
          stock: 3,
        },
      ],
    });
  });

  it('leaves out an opening stock of zero, which needs no permission', () => {
    const rows = combinationRows(preview).map((row) => ({ ...row, price: '500', stock: 0 }));
    expect(toCombinations(preview, rows).combinations[0]).not.toHaveProperty('stock');
  });
});

it('toSpecifications sends only the filled ones', () => {
  const empty = { valueIds: [], textEn: '', textUr: '', numberValue: null };
  expect(
    toSpecifications({
      specifications: {
        fabric: { ...empty, valueIds: ['cotton'] },
        fit: empty,
        care: { ...empty, textEn: ' Wash cold ' },
        weight: { ...empty, numberValue: 0 },
      },
    }),
  ).toEqual([
    { attributeId: 'fabric', valueIds: ['cotton'] },
    { attributeId: 'care', textEn: 'Wash cold', textUr: null },
    { attributeId: 'weight', numberValue: 0 },
  ]);
});
