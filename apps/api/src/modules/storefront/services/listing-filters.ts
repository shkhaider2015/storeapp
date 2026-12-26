import {
  AttributeType,
  FilterDisplay,
  numberFromValueCode,
  type NumberRange,
  parseNumberRange,
} from '@storeapp/shared';
import { type StructureAttribute } from './catalog-structure';

/** What a customer chose for one attribute. Several choices mean "any of these". */
export type AttributeFilter = { attributeId: string } & (
  { valueIds: string[] } | { numbers: number[] } | { range: NumberRange }
);

/**
 * Reads `filters[code]=…` for the attributes this listing offers. Whatever it does not know
 * is ignored rather than refused: links live longer than attributes and their values.
 */
export function parseAttributeFilters(
  given: Readonly<Record<string, string>>,
  attributes: readonly StructureAttribute[],
): AttributeFilter[] {
  return attributes.flatMap((attribute): AttributeFilter[] => {
    const text = Object.hasOwn(given, attribute.code) ? given[attribute.code]! : '';
    const attributeId = attribute.id;
    if (attribute.filterDisplay === FilterDisplay.RANGE) {
      const range = parseNumberRange(text);
      return range ? [{ attributeId, range }] : [];
    }
    const codes = new Set(text.split(','));
    if (attribute.type === AttributeType.NUMBER) {
      const numbers = [...codes].flatMap((code) => numberFromValueCode(code) ?? []);
      return numbers.length ? [{ attributeId, numbers: numbers.sort((a, b) => a - b) }] : [];
    }
    const valueIds = attribute.values.filter((v) => codes.has(v.code)).map((v) => v.id);
    return valueIds.length ? [{ attributeId, valueIds }] : [];
  });
}

export interface ListingCriteria {
  /** Every visible category: a product shows only while its primary category does. */
  visibleCategoryIds: readonly string[];
  /** Only products listed in one of these. */
  categoryIds: readonly string[] | null;
  /** Only these products, e.g. the matches of a search. */
  productIds: readonly string[] | null;
  featured: boolean;
  attributes: readonly AttributeFilter[];
  priceMin: number | null;
  priceMax: number | null;
  inStock: boolean;
}

export class SqlParams {
  readonly values: unknown[] = [];

  /** Adds a value and returns its placeholder. */
  bind(value: unknown): string {
    return `$${this.values.push(value)}`;
  }
}

/** Names of the filters that are not attributes, as they appear in `failed`. */
export const PRICE_FILTER = 'price';
export const STOCK_FILTER = 'stock';

/**
 * CTE `offer`: every variant on sale in the listing, with the names of the filters it does
 * not meet in `failed` (an attribute's id, `price` or `stock`).
 *
 * All filters look at one variant, so "red" and "size M" find a red M, not a red S beside
 * a blue M. The result is the variants with `failed = '{}'`; what an attribute could be
 * changed to is the variants that fail nothing but that attribute.
 */
export function offerCte(criteria: ListingCriteria, params: SqlParams): string {
  const where = [
    `p.status = 'PUBLISHED'`,
    `p.deleted_at IS NULL`,
    `p.primary_category_id = ANY(${params.bind(criteria.visibleCategoryIds)}::uuid[])`,
  ];
  if (criteria.categoryIds) {
    const ids = params.bind(criteria.categoryIds);
    where.push(`(p.primary_category_id = ANY(${ids}::uuid[])
      OR EXISTS (SELECT 1 FROM product_categories x
                  WHERE x.product_id = p.id AND x.category_id = ANY(${ids}::uuid[])))`);
  }
  if (criteria.productIds) {
    where.push(`p.id = ANY(${params.bind(criteria.productIds)}::uuid[])`);
  }
  if (criteria.featured) where.push('p.is_featured');

  const checks = criteria.attributes.map((filter) => [
    params.bind(filter.attributeId),
    attributeCondition(filter, params),
  ]);
  const price = [
    ...(criteria.priceMin === null ? [] : [`v.price >= ${params.bind(criteria.priceMin)}::bigint`]),
    ...(criteria.priceMax === null ? [] : [`v.price <= ${params.bind(criteria.priceMax)}::bigint`]),
  ];
  if (price.length) checks.push([`'${PRICE_FILTER}'`, price.join(' AND ')]);
  if (criteria.inStock) checks.push([`'${STOCK_FILTER}'`, 'v.stock > 0']);

  const failed = checks.map(([name, sql]) => `CASE WHEN ${sql} THEN NULL ELSE ${name}::text END`);
  return `offer AS MATERIALIZED (
    SELECT v.id AS variant_id, v.product_id, v.price, v.stock > 0 AS in_stock,
           array_remove(ARRAY[${failed.join(', ')}]::text[], NULL) AS failed
      FROM products p
      JOIN product_variants v
        ON v.product_id = p.id AND v.status = 'ACTIVE' AND v.deleted_at IS NULL
     WHERE ${where.join('\n       AND ')})`;
}

/** An attribute describes the variant or the whole product, depending on the category. */
function attributeCondition(filter: AttributeFilter, params: SqlParams): string {
  if ('valueIds' in filter) {
    const ids = params.bind(filter.valueIds);
    return `(EXISTS (SELECT 1 FROM variant_attribute_values x
                      WHERE x.variant_id = v.id AND x.attribute_value_id = ANY(${ids}::uuid[]))
          OR EXISTS (SELECT 1 FROM product_specifications s
                      WHERE s.product_id = p.id AND s.attribute_value_id = ANY(${ids}::uuid[])))`;
  }
  const attribute = params.bind(filter.attributeId);
  const matches = numberCondition(filter, params);
  return `(EXISTS (SELECT 1 FROM variant_attribute_values x
                     JOIN attribute_values av ON av.id = x.attribute_value_id
                    WHERE x.variant_id = v.id AND x.attribute_id = ${attribute}::uuid
                      AND ${matches('av.numeric_value')})
        OR EXISTS (SELECT 1 FROM product_specifications s
                    WHERE s.product_id = p.id AND s.attribute_id = ${attribute}::uuid
                      AND ${matches('s.number_value')}))`;
}

function numberCondition(
  filter: Exclude<AttributeFilter, { valueIds: string[] }>,
  params: SqlParams,
): (column: string) => string {
  if ('numbers' in filter) {
    const numbers = params.bind(filter.numbers);
    return (column) => `${column} = ANY(${numbers}::numeric[])`;
  }
  const { min, max } = filter.range;
  const from = min === null ? null : params.bind(min);
  const to = max === null ? null : params.bind(max);
  return (column) =>
    [from && `${column} >= ${from}::numeric`, to && `${column} <= ${to}::numeric`]
      .filter(Boolean)
      .join(' AND ');
}
