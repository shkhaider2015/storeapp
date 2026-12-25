import { type Schema } from '@storeapp/api-client';
import {
  type AttributeRole,
  type Locale,
  paisaToRupeeInput,
  parseRupeeInput,
} from '@storeapp/shared';
import {
  type BulkVariantFormValues,
  type CombinationFormRow,
  type SpecificationsFormValues,
  type VariantFormValues,
} from '@/forms/product';
import { type CategoryAttribute, type CategoryAttributes } from './catalog-api';
import { localLabel } from './localized';
import { type CombinationPreview, type NewVariant, type ProductVariant } from './products-api';

type SpecificationInput = Schema<'SpecificationInputDto'>;

/** What a category's products have: the nearest assignment of each attribute wins. */
export function effectiveAttributes(
  assignments: Pick<CategoryAttributes, 'own' | 'inherited'>,
  role: AttributeRole,
): CategoryAttribute[] {
  const own = new Map(assignments.own.map((a) => [a.attribute.id, a]));
  const inheritedIds = new Set(assignments.inherited.map((a) => a.attribute.id));
  return [
    ...assignments.inherited.map((a) => own.get(a.attribute.id) ?? a),
    ...assignments.own.filter((a) => !inheritedIds.has(a.attribute.id)),
  ].filter((a) => a.role === role);
}

/** `Navy / M`, or `50 ml` with the unit of the axis; empty for a product without options. */
export function combinationLabel(
  values: readonly { attributeId: string; labelEn: string; labelUr: string | null }[],
  axes: readonly { id: string; unit: string | null }[],
  locale: Locale,
): string {
  const units = new Map(axes.map((axis) => [axis.id, axis.unit]));
  return values
    .map((value) =>
      [localLabel(value, locale), units.get(value.attributeId)].filter(Boolean).join(' '),
    )
    .join(' / ');
}

const optionalRupees = (paisa: number | null) => (paisa === null ? '' : paisaToRupeeInput(paisa));
const optionalPaisa = (rupees: string) => (rupees.trim() ? parseRupeeInput(rupees) : null);
/** For amounts the form has already checked. */
const requiredPaisa = (rupees: string) => parseRupeeInput(rupees) ?? 0;

export function variantFormValues(variant: ProductVariant): VariantFormValues {
  return {
    sku: variant.sku,
    barcode: variant.barcode ?? '',
    price: paisaToRupeeInput(variant.price),
    compareAtPrice: optionalRupees(variant.compareAtPrice),
    weightGrams: variant.weightGrams,
    lowStockThreshold: variant.lowStockThreshold,
  };
}

export function toVariantBody(
  values: VariantFormValues,
): Omit<Schema<'UpdateVariantDto'>, 'version'> {
  return {
    sku: values.sku.trim().toUpperCase(),
    barcode: values.barcode.trim() || null,
    price: requiredPaisa(values.price),
    compareAtPrice: optionalPaisa(values.compareAtPrice),
    weightGrams: values.weightGrams,
    lowStockThreshold: values.lowStockThreshold,
  };
}

/** Only what was filled in; empty when nothing was. */
export function toBulkBody(
  values: BulkVariantFormValues,
): Omit<Schema<'BulkUpdateVariantsDto'>, 'variants'> {
  const oldPrice = optionalPaisa(values.compareAtPrice);
  return {
    ...(values.price.trim() && { price: requiredPaisa(values.price) }),
    ...(values.removeOldPrice
      ? { compareAtPrice: null }
      : oldPrice !== null && { compareAtPrice: oldPrice }),
    ...(values.weightGrams !== null && { weightGrams: values.weightGrams }),
    ...(values.lowStockThreshold !== null && { lowStockThreshold: values.lowStockThreshold }),
  };
}

/** The preview as form rows; combinations the product already has start unticked. */
export function combinationRows(preview: readonly CombinationPreview[]): CombinationFormRow[] {
  return preview.map((combination) => ({
    include: combination.existingVariantId === null,
    sku: combination.sku,
    price: '',
    compareAtPrice: '',
    weightGrams: null,
    stock: null,
  }));
}

/** The ticked rows as a request, and which row each combination came from. */
export function toCombinations(
  preview: readonly CombinationPreview[],
  rows: readonly CombinationFormRow[],
): { combinations: NewVariant[]; rowIndexes: number[] } {
  const rowIndexes = rows.flatMap((row, index) => (row.include ? [index] : []));
  return {
    rowIndexes,
    combinations: rowIndexes.map((index) => {
      const row = rows[index]!;
      return {
        valueIds: preview[index]!.values.map((v) => v.valueId),
        sku: row.sku.trim().toUpperCase(),
        price: requiredPaisa(row.price),
        compareAtPrice: optionalPaisa(row.compareAtPrice),
        weightGrams: row.weightGrams,
        ...(row.stock ? { stock: row.stock } : {}),
      };
    }),
  };
}

/** Filled specifications only: the API replaces the whole list. */
export function toSpecifications({
  specifications,
}: SpecificationsFormValues): SpecificationInput[] {
  return Object.entries(specifications).flatMap(([attributeId, value]): SpecificationInput[] => {
    if (value.valueIds.length) return [{ attributeId, valueIds: value.valueIds }];
    if (value.numberValue !== null) return [{ attributeId, numberValue: value.numberValue }];
    const textEn = value.textEn?.trim();
    return textEn ? [{ attributeId, textEn, textUr: value.textUr?.trim() || null }] : [];
  });
}
