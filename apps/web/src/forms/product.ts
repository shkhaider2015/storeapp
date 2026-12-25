import {
  AttributeType,
  CatalogLimits,
  ImageLimits,
  InventoryLimits,
  InventoryMovementType,
  MANUAL_MOVEMENT_TYPES,
  type ManualMovementType,
  missingUrduFields,
  parseRupeeInput,
  Patterns,
  PRODUCT_BILINGUAL_FIELDS,
  ProductLimits as L,
  SettingsLimits,
} from '@storeapp/shared';
import * as yup from 'yup';
import { attributeNumber, RETURNABLE_CHOICES } from './catalog';
import { optionalText, requiredText, rupees, urduText, type ValidationT } from './validation';

/** Create a product: the rest is filled in on its own page. */
export function newProductSchema(t: ValidationT) {
  return yup.object({
    nameEn: requiredText(t, L.NAME_MAX),
    nameUr: optionalText(t, L.NAME_MAX),
    slug: requiredText(t, CatalogLimits.SLUG_MAX).matches(Patterns.SLUG, t('slug')),
    primaryCategoryId: yup.string().required(t('required')),
  });
}
export type NewProductFormValues = yup.InferType<ReturnType<typeof newProductSchema>>;

/** The Details tab. `published`: the product must keep its Urdu text. */
export function productSchema(t: ValidationT, { published }: { published: boolean }) {
  const urdu = (field: string, max: number) =>
    urduText<object>(
      t,
      max,
      (values) => published && missingUrduFields(values, PRODUCT_BILINGUAL_FIELDS).includes(field),
    );
  return newProductSchema(t).shape({
    nameUr: urdu('nameUr', L.NAME_MAX),
    categoryIds: yup
      .array(yup.string().required())
      .max(L.EXTRA_CATEGORIES_MAX, t('chooseAtMost', { max: L.EXTRA_CATEGORIES_MAX }))
      .required(),
    shortDescriptionEn: optionalText(t, L.SHORT_DESCRIPTION_MAX),
    shortDescriptionUr: urdu('shortDescriptionUr', L.SHORT_DESCRIPTION_MAX),
    descriptionEn: optionalText(t, L.DESCRIPTION_MAX),
    descriptionUr: urdu('descriptionUr', L.DESCRIPTION_MAX),
    seoTitleEn: optionalText(t, CatalogLimits.SEO_TITLE_MAX),
    seoTitleUr: urdu('seoTitleUr', CatalogLimits.SEO_TITLE_MAX),
    seoDescriptionEn: optionalText(t, CatalogLimits.SEO_DESCRIPTION_MAX),
    seoDescriptionUr: urdu('seoDescriptionUr', CatalogLimits.SEO_DESCRIPTION_MAX),
    returnable: yup.string().oneOf(RETURNABLE_CHOICES).required(t('required')),
    isFeatured: yup.boolean().required(),
  });
}
export type ProductFormValues = yup.InferType<ReturnType<typeof productSchema>>;

/** What a picture shows, for people who cannot see it. */
export function altTextSchema(t: ValidationT) {
  return yup.object({
    altEn: optionalText(t, ImageLimits.ALT_MAX),
    altUr: optionalText(t, ImageLimits.ALT_MAX),
  });
}

/** One specification; which fields count depends on the attribute's type. */
export interface SpecificationValues {
  valueIds: string[];
  textEn: string | null;
  textUr: string | null;
  numberValue: number | null;
}
export interface SpecificationsFormValues {
  /** By attribute id. */
  specifications: Record<string, SpecificationValues>;
}

/**
 * The Specifications tab. Empty ones are left out of the request; a required one that is
 * empty is listed with what is left to do before publishing.
 */
export function specificationsSchema(
  t: ValidationT,
  attributes: readonly { id: string; type: AttributeType }[],
  { published }: { published: boolean },
) {
  const byType = (type: AttributeType) => {
    if (type === AttributeType.NUMBER) return yup.object({ numberValue: attributeNumber(t) });
    if (type === AttributeType.TEXT) {
      return yup.object({
        textEn: optionalText(t, L.SPECIFICATION_TEXT_MAX).test(
          'english',
          t('required'),
          (value, { parent }) => Boolean(value) || !(parent as SpecificationValues).textUr,
        ),
        textUr: urduText<SpecificationValues>(t, L.SPECIFICATION_TEXT_MAX, ({ textEn }) =>
          Boolean(published && textEn),
        ),
      });
    }
    return yup.object({
      valueIds: yup
        .array(yup.string().required())
        .max(L.SPECIFICATION_VALUES_MAX, t('chooseAtMost', { max: L.SPECIFICATION_VALUES_MAX })),
    });
  };
  return yup.object({
    specifications: yup.object(Object.fromEntries(attributes.map((a) => [a.id, byType(a.type)]))),
  });
}

/** A price in rupees, above zero. */
function price(t: ValidationT, { optional }: { optional: boolean }) {
  return rupees(t, { optional })
    .test('aboveZero', t('aboveZero'), (value) => !value || parseRupeeInput(value) !== 0)
    .test(
      'max',
      t('outOfRange'),
      (value) => !value || (parseRupeeInput(value) ?? 0) <= L.PRICE_MAX,
    );
}

/** The crossed-out old price: empty, or higher than the `price` next to it. */
function oldPrice(t: ValidationT) {
  return price(t, { optional: true }).test('abovePrice', t('abovePrice'), (value, { parent }) => {
    const old = value ? parseRupeeInput(value) : null;
    const now = parseRupeeInput((parent as { price?: string }).price ?? '');
    return old === null || now === null || old > now;
  });
}

function optionalWholeNumber(t: ValidationT, min: number, max: number) {
  return yup
    .number()
    .nullable()
    .integer(t('wholeNumber'))
    .min(min, t('range', { min, max }))
    .max(max, t('range', { min, max }));
}

function sku(t: ValidationT) {
  return requiredText(t, L.SKU_MAX).uppercase().matches(Patterns.SKU, t('sku'));
}

const weight = (t: ValidationT) => optionalWholeNumber(t, 1, L.WEIGHT_GRAMS_MAX);
const lowStock = (t: ValidationT) => optionalWholeNumber(t, 0, SettingsLimits.LOW_STOCK_MAX);

/** One variant. Prices are rupees as typed. */
export function variantSchema(t: ValidationT) {
  return yup.object({
    sku: sku(t),
    barcode: yup
      .string()
      .trim()
      .matches(Patterns.BARCODE, { message: t('barcode'), excludeEmptyString: true }),
    price: price(t, { optional: false }),
    compareAtPrice: oldPrice(t),
    weightGrams: weight(t),
    lowStockThreshold: lowStock(t),
  });
}
export interface VariantFormValues {
  sku: string;
  barcode: string;
  price: string;
  compareAtPrice: string;
  weightGrams: number | null;
  lowStockThreshold: number | null;
}

/** The same change for several variants; an empty field changes nothing. */
export function bulkVariantSchema(t: ValidationT) {
  return yup.object({
    price: price(t, { optional: true }),
    removeOldPrice: yup.boolean().required(),
    compareAtPrice: oldPrice(t),
    weightGrams: weight(t),
    lowStockThreshold: lowStock(t),
  });
}
export interface BulkVariantFormValues {
  price: string;
  removeOldPrice: boolean;
  compareAtPrice: string;
  weightGrams: number | null;
  lowStockThreshold: number | null;
}

/** One previewed combination. Only the ticked ones are created, so only those are checked. */
export interface CombinationFormRow {
  include: boolean;
  sku: string;
  price: string;
  compareAtPrice: string;
  weightGrams: number | null;
  stock: number | null;
}
export interface CombinationsFormValues {
  rows: CombinationFormRow[];
}

export function combinationsSchema(t: ValidationT) {
  const included = yup.object({
    sku: sku(t),
    price: price(t, { optional: false }),
    compareAtPrice: oldPrice(t),
    weightGrams: weight(t),
    stock: optionalWholeNumber(t, 0, InventoryLimits.QUANTITY_MAX),
  });
  const ignored = yup.object({});
  return yup.object({
    rows: yup
      .array(yup.lazy((row: CombinationFormRow) => (row.include ? included : ignored)))
      .test(
        'some',
        t('chooseAtLeastOne'),
        (rows) => rows?.some((row) => (row as CombinationFormRow).include) ?? false,
      ),
  });
}

export interface AdjustStockFormValues {
  type: ManualMovementType;
  /** Units to add, or remove when negative; for a write-off how many are written off. */
  quantity: number | null;
  reason: string;
}

/** A manual stock change of a variant that has `stock` units now. */
export function adjustStockSchema(t: ValidationT, stock: number) {
  const max = InventoryLimits.QUANTITY_MAX;
  return yup.object({
    type: yup.string().oneOf(MANUAL_MOVEMENT_TYPES).required(t('required')),
    quantity: yup
      .number()
      .nullable()
      .required(t('required'))
      .integer(t('wholeNumber'))
      .when('type', ([type], schema) =>
        type === InventoryMovementType.DAMAGED_WRITE_OFF
          ? schema.min(1, t('min', { min: 1 })).max(stock, t('notInStock', { stock }))
          : schema
              .notOneOf([0], t('notZero'))
              .min(-stock, t('notInStock', { stock }))
              .max(max - stock, t('outOfRange')),
      ),
    reason: requiredText(t, InventoryLimits.REASON_MAX),
  });
}

/** Units to add, or remove when negative. */
export function stockDelta({ type, quantity }: AdjustStockFormValues): number {
  const units = quantity ?? 0;
  return type === InventoryMovementType.DAMAGED_WRITE_OFF ? -units : units;
}
