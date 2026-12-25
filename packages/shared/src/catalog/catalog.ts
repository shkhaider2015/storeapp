/**
 * Catalog rules shared by the API and the admin forms (docs/02-data-model.md §4):
 * attribute types, how each may be used, and the Urdu publishing rule.
 */

export const AttributeType = {
  /** One or more values from a list, e.g. Size, Fragrance notes. */
  SELECT: 'SELECT',
  /** A list of values, each with a colour. */
  COLOR_SWATCH: 'COLOR_SWATCH',
  /** Free text per product; no predefined values. */
  TEXT: 'TEXT',
  /** A number with an optional unit, e.g. Volume in ml. */
  NUMBER: 'NUMBER',
} as const;
export type AttributeType = (typeof AttributeType)[keyof typeof AttributeType];

export const FilterDisplay = {
  CHECKBOX: 'CHECKBOX',
  SWATCH: 'SWATCH',
  RANGE: 'RANGE',
  /** Never offered as a storefront filter. */
  NONE: 'NONE',
} as const;
export type FilterDisplay = (typeof FilterDisplay)[keyof typeof FilterDisplay];

export const AttributeRole = {
  /** Splits a product into variants (Size, Colour, Volume). */
  VARIANT: 'VARIANT',
  /** Describes the product (Fabric, Concentration). */
  SPECIFICATION: 'SPECIFICATION',
} as const;
export type AttributeRole = (typeof AttributeRole)[keyof typeof AttributeRole];

interface AttributeTypeRules {
  /** Allowed `filter_display` values; the first is the default. */
  filterDisplays: readonly FilterDisplay[];
  roles: readonly AttributeRole[];
  /** Has rows in attribute_values. */
  hasValues: boolean;
  hasUnit: boolean;
}

const F = FilterDisplay;
const R = AttributeRole;

export const ATTRIBUTE_TYPE_RULES: Readonly<Record<AttributeType, AttributeTypeRules>> = {
  SELECT: {
    filterDisplays: [F.CHECKBOX, F.NONE],
    roles: [R.VARIANT, R.SPECIFICATION],
    hasValues: true,
    hasUnit: false,
  },
  COLOR_SWATCH: {
    filterDisplays: [F.SWATCH, F.CHECKBOX, F.NONE],
    roles: [R.VARIANT, R.SPECIFICATION],
    hasValues: true,
    hasUnit: false,
  },
  // Free text can't be listed as choices, so it neither filters nor makes variants.
  TEXT: { filterDisplays: [F.NONE], roles: [R.SPECIFICATION], hasValues: false, hasUnit: false },
  NUMBER: {
    filterDisplays: [F.CHECKBOX, F.RANGE, F.NONE],
    roles: [R.VARIANT, R.SPECIFICATION],
    hasValues: true,
    hasUnit: true,
  },
};

/** An `xxxEn` / `xxxUr` pair, by its base name. */
export interface BilingualFieldRule {
  field: string;
  /** Always needed to publish; otherwise Urdu is needed only when English is filled. */
  required: boolean;
}

export const CATEGORY_BILINGUAL_FIELDS = [
  { field: 'name', required: true },
  { field: 'description', required: false },
  { field: 'seoTitle', required: false },
  { field: 'seoDescription', required: false },
] as const satisfies readonly BilingualFieldRule[];

export const ATTRIBUTE_BILINGUAL_FIELDS = [
  { field: 'name', required: true },
] as const satisfies readonly BilingualFieldRule[];

export const ATTRIBUTE_VALUE_BILINGUAL_FIELDS = [
  { field: 'label', required: true },
] as const satisfies readonly BilingualFieldRule[];

const isBlank = (value: unknown) => typeof value !== 'string' || value.trim() === '';

/**
 * The Urdu properties (`nameUr`, …) still missing before a record may be published
 * (CLAUDE.md rule 23). Empty = ready.
 */
export function missingUrduFields(record: object, rules: readonly BilingualFieldRule[]): string[] {
  const values = record as Record<string, unknown>;
  return rules
    .filter(({ field, required }) => required || !isBlank(values[`${field}En`]))
    .map(({ field }) => `${field}Ur`)
    .filter((key) => isBlank(values[key]));
}

/** Lower-case ASCII words joined by `separator`: `Men’s Shirts` → `mens-shirts`. */
export function slugify(text: string, separator: '-' | '_' = '-'): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'\u2019]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, separator)
    .replace(/^[-_]+|[-_]+$/g, '');
}

/** Code and label of a NUMBER value: `2.5` → code `2_5`, label `2.5` in both languages. */
export function numericValueIdentity(value: number): { code: string; label: string } {
  const label = String(value);
  return { code: label.replace('.', '_'), label };
}
