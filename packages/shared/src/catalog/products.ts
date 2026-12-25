import { ProductStatus } from '../enums/statuses';
import { type BilingualFieldRule, missingUrduFields } from './catalog';

/** Product rules shared by the API and the admin forms (docs/02-data-model.md §4). */

export const PRODUCT_BILINGUAL_FIELDS = [
  { field: 'name', required: true },
  { field: 'shortDescription', required: false },
  { field: 'description', required: false },
  { field: 'seoTitle', required: false },
  { field: 'seoDescription', required: false },
] as const satisfies readonly BilingualFieldRule[];

/** One variant attribute and the values chosen for it. */
export interface AxisSelection {
  attributeId: string;
  valueIds: readonly string[];
}

export interface CombinationValue {
  attributeId: string;
  valueId: string;
}

/**
 * Every combination of the chosen values, the first axis varying slowest: Red/S, Red/M,
 * Blue/S, … No axes gives one empty combination, the single variant of a simple product.
 */
export function variantCombinations(axes: readonly AxisSelection[]): CombinationValue[][] {
  return axes.reduce<CombinationValue[][]>(
    (rows, { attributeId, valueIds }) =>
      rows.flatMap((row) => valueIds.map((valueId) => [...row, { attributeId, valueId }])),
    [[]],
  );
}

/** How many combinations `variantCombinations` would make, without making them. */
export function combinationCount(axes: readonly AxisSelection[]): number {
  return axes.reduce((count, { valueIds }) => count * valueIds.length, 1);
}

/** Identifies a combination within its product, whatever the order of the axes. */
export function combinationKey(valueIds: readonly string[]): string {
  return [...valueIds].sort().join('|');
}

/** A readable SKU from the product slug and value codes: `linen-kurta`, `navy`, `m` → `LINEN-KURTA-NAVY-M`. */
export function suggestSku(slug: string, valueCodes: readonly string[], maxLength: number): string {
  const suffix = valueCodes.map((code) => `-${code}`).join('');
  const base = slug.slice(0, Math.max(1, maxLength - suffix.length)).replace(/-+$/, '');
  return `${base}${suffix}`.toUpperCase().slice(0, maxLength);
}

/** Why a product cannot be published yet. */
export const ProductIssueCode = {
  /** `field` is the empty Urdu property, e.g. `nameUr`. */
  URDU_REQUIRED: 'URDU_REQUIRED',
  /** A required specification has no value; `attributeId` says which. */
  SPECIFICATION_REQUIRED: 'SPECIFICATION_REQUIRED',
  SPECIFICATION_URDU_REQUIRED: 'SPECIFICATION_URDU_REQUIRED',
  /** A required variant attribute is not one of the product's axes. */
  AXIS_REQUIRED: 'AXIS_REQUIRED',
  ACTIVE_VARIANT_REQUIRED: 'ACTIVE_VARIANT_REQUIRED',
} as const;
export type ProductIssueCode = (typeof ProductIssueCode)[keyof typeof ProductIssueCode];

export interface ProductIssue {
  code: ProductIssueCode;
  field: string | null;
  attributeId: string | null;
}

export interface ProductReadiness {
  product: object;
  /** Attributes of the primary category, with what it requires. */
  requiredSpecificationIds: readonly string[];
  requiredAxisIds: readonly string[];
  specifications: readonly {
    attributeId: string;
    textEn: string | null;
    textUr: string | null;
  }[];
  axisIds: readonly string[];
  /** Variants that are active; each always has a price. */
  activeVariantCount: number;
}

/** What is left to do before a product may be published; empty = ready. */
export function productIssues(input: ProductReadiness): ProductIssue[] {
  const filled = new Set(input.specifications.map((s) => s.attributeId));
  const axes = new Set(input.axisIds);
  return [
    ...missingUrduFields(input.product, PRODUCT_BILINGUAL_FIELDS).map((field) => ({
      code: ProductIssueCode.URDU_REQUIRED,
      field,
      attributeId: null,
    })),
    ...input.requiredSpecificationIds
      .filter((id) => !filled.has(id))
      .map((attributeId) => ({
        code: ProductIssueCode.SPECIFICATION_REQUIRED,
        field: null,
        attributeId,
      })),
    ...input.specifications
      .filter((s) => s.textEn !== null && !s.textUr)
      .map(({ attributeId }) => ({
        code: ProductIssueCode.SPECIFICATION_URDU_REQUIRED,
        field: null,
        attributeId,
      })),
    ...input.requiredAxisIds
      .filter((id) => !axes.has(id))
      .map((attributeId) => ({ code: ProductIssueCode.AXIS_REQUIRED, field: null, attributeId })),
    ...(input.activeVariantCount > 0
      ? []
      : [{ code: ProductIssueCode.ACTIVE_VARIANT_REQUIRED, field: null, attributeId: null }]),
  ];
}

const URDU_ISSUES: readonly ProductIssueCode[] = [
  ProductIssueCode.URDU_REQUIRED,
  ProductIssueCode.SPECIFICATION_URDU_REQUIRED,
];

/** `products.urdu_complete`: no Urdu text is missing. */
export function isUrduComplete(issues: readonly ProductIssue[]): boolean {
  return !issues.some((issue) => URDU_ISSUES.includes(issue.code));
}

/** Only a product customers cannot see may be deleted. */
export function isProductDeletable(status: ProductStatus): boolean {
  return status !== ProductStatus.PUBLISHED;
}
