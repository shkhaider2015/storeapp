import { AttributeType, InventoryMovementType, ProductLimits } from '@storeapp/shared';
import { type Schema, ValidationError } from 'yup';
import {
  adjustStockSchema,
  bulkVariantSchema,
  combinationsSchema,
  newProductSchema,
  productSchema,
  specificationsSchema,
  stockDelta,
  variantSchema,
} from './product';
import { testT } from './test-translator';

/** `{ path: message }` for every failure, or `{}` when the values pass. */
async function errorsOf(schema: Schema, values: unknown): Promise<Record<string, string>> {
  try {
    await schema.validate(values, { abortEarly: false });
    return {};
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    const errors = error.inner.length ? error.inner : [error];
    return Object.fromEntries(errors.map((e) => [e.path ?? '', e.message]));
  }
}

const VARIANT = {
  sku: 'KURTA-M',
  barcode: '',
  price: '1500',
  compareAtPrice: '',
  weightGrams: null,
  lowStockThreshold: null,
};

describe('product schemas', () => {
  const draft = { nameEn: 'Kurta', nameUr: '', slug: 'kurta', primaryCategoryId: 'men' };
  const product = {
    ...draft,
    categoryIds: [],
    descriptionEn: 'Soft',
    descriptionUr: '',
    returnable: 'inherit',
    isFeatured: false,
  };

  it('a draft needs an English name, an address and a category', async () => {
    expect(await errorsOf(newProductSchema(testT), draft)).toEqual({});
    expect(
      await errorsOf(newProductSchema(testT), {
        ...draft,
        nameEn: ' ',
        slug: 'Not A Slug',
        primaryCategoryId: '',
      }),
    ).toEqual({ nameEn: 'required', slug: 'slug', primaryCategoryId: 'required' });
  });

  it('a published product keeps the Urdu of everything written in English', async () => {
    expect(await errorsOf(productSchema(testT, { published: false }), product)).toEqual({});
    expect(await errorsOf(productSchema(testT, { published: true }), product)).toEqual({
      nameUr: 'urduRequired',
      descriptionUr: 'urduRequired',
    });
  });
});

describe('specifications schema', () => {
  const attributes = [
    { id: 'care', type: AttributeType.TEXT },
    { id: 'weight', type: AttributeType.NUMBER },
    { id: 'fabric', type: AttributeType.SELECT },
  ];
  const empty = { valueIds: [], textEn: '', textUr: '', numberValue: null };
  const values = (care: object, weight: object = {}) => ({
    specifications: {
      care: { ...empty, ...care },
      weight: { ...empty, ...weight },
      fabric: empty,
    },
  });

  it('may be left empty', async () => {
    const schema = specificationsSchema(testT, attributes, { published: true });
    expect(await errorsOf(schema, values({}))).toEqual({});
  });

  it('asks for the other language and refuses negative numbers', async () => {
    const published = specificationsSchema(testT, attributes, { published: true });
    const draft = specificationsSchema(testT, attributes, { published: false });
    expect(await errorsOf(published, values({ textEn: 'Wash cold' }))).toEqual({
      'specifications.care.textUr': 'urduRequired',
    });
    expect(await errorsOf(draft, values({ textEn: 'Wash cold' }))).toEqual({});
    expect(
      Object.keys(await errorsOf(draft, values({ textUr: 'دھوئیں' }, { numberValue: -1 }))),
    ).toEqual(['specifications.care.textEn', 'specifications.weight.numberValue']);
  });
});

describe('variant schemas', () => {
  it('takes lower-case SKUs and rupees', async () => {
    const values = { ...VARIANT, sku: 'kurta-m', price: '1,500.50', compareAtPrice: '1600' };
    expect(await errorsOf(variantSchema(testT), values)).toEqual({});
  });

  it('refuses free products, an old price that is not higher, and bad codes', async () => {
    expect(await errorsOf(variantSchema(testT), { ...VARIANT, price: '0' })).toEqual({
      price: 'aboveZero',
    });
    expect(
      await errorsOf(variantSchema(testT), {
        ...VARIANT,
        sku: 'KURTA M',
        barcode: 'a b',
        compareAtPrice: '1500',
      }),
    ).toEqual({ sku: 'sku', barcode: 'barcode', compareAtPrice: 'abovePrice' });
    const tooHigh = String(ProductLimits.PRICE_MAX / 100 + 1);
    expect(await errorsOf(variantSchema(testT), { ...VARIANT, price: tooHigh })).toEqual({
      price: 'outOfRange',
    });
  });

  it('a bulk change may leave everything empty', async () => {
    expect(
      await errorsOf(bulkVariantSchema(testT), { ...VARIANT, price: '', removeOldPrice: false }),
    ).toEqual({});
  });

  it('checks only the ticked combinations, and needs one', async () => {
    const row = {
      include: true,
      sku: 'A',
      price: '10',
      compareAtPrice: '',
      weightGrams: null,
      stock: 0,
    };
    const ignored = { ...row, include: false, sku: '', price: '' };
    const schema = combinationsSchema(testT);
    expect(await errorsOf(schema, { rows: [row, ignored] })).toEqual({});
    expect(await errorsOf(schema, { rows: [ignored] })).toEqual({ rows: 'chooseAtLeastOne' });
    expect(await errorsOf(schema, { rows: [ignored, { ...row, price: '' }] })).toEqual({
      'rows[1].price': 'required',
    });
  });
});

describe('stock adjustments', () => {
  const { MANUAL_ADJUSTMENT, DAMAGED_WRITE_OFF } = InventoryMovementType;
  const errors = (type: string, quantity: number | null) =>
    errorsOf(adjustStockSchema(testT, 5), { type, quantity, reason: 'Counted' });

  it('a correction goes either way but never below zero', async () => {
    expect(await errors(MANUAL_ADJUSTMENT, -5)).toEqual({});
    expect(await errors(MANUAL_ADJUSTMENT, 12)).toEqual({});
    expect(await errors(MANUAL_ADJUSTMENT, -6)).toEqual({ quantity: 'notInStock {"stock":5}' });
    expect(await errors(MANUAL_ADJUSTMENT, 0)).toEqual({ quantity: 'notZero' });
    expect(await errors(MANUAL_ADJUSTMENT, null)).toEqual({ quantity: 'required' });
  });

  it('a write-off counts the units lost', async () => {
    expect(await errors(DAMAGED_WRITE_OFF, 5)).toEqual({});
    expect(await errors(DAMAGED_WRITE_OFF, 6)).toEqual({ quantity: 'notInStock {"stock":5}' });
    expect(await errors(DAMAGED_WRITE_OFF, -1)).toEqual({ quantity: 'min {"min":1}' });
    expect(stockDelta({ type: DAMAGED_WRITE_OFF, quantity: 5, reason: '' })).toBe(-5);
    expect(stockDelta({ type: MANUAL_ADJUSTMENT, quantity: 5, reason: '' })).toBe(5);
  });
});
