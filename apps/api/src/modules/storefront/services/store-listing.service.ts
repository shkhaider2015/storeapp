import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  AttributeType,
  ErrorCode,
  FilterDisplay,
  numericValueIdentity,
  ProductSort,
  StorefrontLimits,
} from '@storeapp/shared';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { ImagesService } from '../../media/services/images.service';
import { SearchService } from '../../search/search.service';
import {
  type FacetDto,
  type StoreProductCardDto,
  type StoreProductListDto,
  type SuggestionsDto,
} from '../dto/store-product.dto';
import { toCategoryLink, toStoreImage } from '../storefront.mapper';
import { CatalogCacheService } from './catalog-cache.service';
import {
  type CatalogStructure,
  filterAttributes,
  type StructureAttribute,
  subtreeIds,
} from './catalog-structure';
import { CatalogStructureService } from './catalog-structure.service';
import {
  type AttributeFilter,
  type ListingCriteria,
  offerCte,
  parseAttributeFilters,
  PRICE_FILTER,
  SqlParams,
  STOCK_FILTER,
} from './listing-filters';

const TTL_SECONDS = 300;

export interface ListingQuery {
  category?: string;
  q?: string;
  filters?: Record<string, string>;
  priceMin?: number;
  priceMax?: number;
  inStock?: boolean;
  featured?: boolean;
  sort?: ProductSort;
  page: number;
  pageSize: number;
}

interface FacetRows {
  total: number;
  in_stock: number;
  price: { min: number; max: number } | null;
  values: { attribute_id: string; value_id: string; count: number }[];
  numbers: { attribute_id: string; number: number; count: number }[];
}

const ORDER_SQL: Record<Exclude<ProductSort, 'relevance'>, string> = {
  newest: 'p.published_at DESC, p.id DESC',
  price_asc: 'p.min_price ASC, p.published_at DESC, p.id DESC',
  price_desc: 'p.min_price DESC, p.published_at DESC, p.id DESC',
};

/** Product lists for customers, with the filters that make sense for them. */
@Injectable()
export class StoreListingService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly structure: CatalogStructureService,
    private readonly search: SearchService,
    private readonly images: ImagesService,
    private readonly cache: CatalogCacheService,
  ) {}

  async list(query: ListingQuery): Promise<StoreProductListDto> {
    const cache = await this.cache.open();
    const structure = await this.structure.get(cache);
    const category = query.category
      ? structure.categories.find((c) => c.slug === query.category)
      : null;
    if (category === undefined) throw DomainError.notFound('Category not found');

    const attributes = filterAttributes(structure, category?.id ?? null);
    const filters = parseAttributeFilters(query.filters ?? {}, attributes);
    const text = query.q?.toLowerCase() ?? null;
    const sort = this.sortOf(query.sort, text !== null);
    const { page, pageSize, priceMin = null, priceMax = null } = query;
    const inStock = query.inStock ?? false;
    const featured = query.featured ?? false;
    const categoryId = category?.id ?? null;

    // Only what changes the result, so equal requests written differently share an entry.
    const key = createHash('sha256')
      .update(
        JSON.stringify([
          categoryId,
          text,
          filters,
          priceMin,
          priceMax,
          inStock,
          featured,
          sort,
          page,
          pageSize,
        ]),
      )
      .digest('base64url');
    return cache.getOrLoad(`list:${key}`, TTL_SECONDS, async () => {
      const productIds =
        text === null
          ? null
          : await this.search.searchProducts(text, StorefrontLimits.SEARCH_RESULTS_MAX);
      const criteria: ListingCriteria = {
        visibleCategoryIds: structure.categories.map((c) => c.id),
        categoryIds: category ? subtreeIds(structure, category.id) : null,
        productIds,
        featured,
        attributes: filters,
        priceMin,
        priceMax,
        inStock,
      };
      const [facets, items] = await Promise.all([
        this.facets(criteria, attributes),
        this.items(criteria, sort, page, pageSize),
      ]);
      return {
        items,
        page,
        pageSize,
        total: facets.total,
        facets: {
          attributes: attributes.flatMap(
            (a) =>
              toFacet(
                a,
                facets,
                filters.find((f) => f.attributeId === a.id),
              ) ?? [],
          ),
          price: facets.price,
          inStock: facets.in_stock,
        },
      };
    });
  }

  /** For the search box, while typing. */
  async suggest(q: string): Promise<SuggestionsDto> {
    const text = q.toLowerCase();
    if (text.length < StorefrontLimits.SUGGEST_MIN_CHARS) return { categories: [], products: [] };
    const cache = await this.cache.open();
    const structure = await this.structure.get(cache);
    const visible = structure.categories.map((c) => c.id);
    const key = createHash('sha256').update(text).digest('base64url');
    return cache.getOrLoad(`suggest:${key}`, TTL_SECONDS, async () => {
      const [categoryIds, productIds] = await Promise.all([
        this.search.searchCategories(text, visible, StorefrontLimits.SUGGEST_CATEGORIES),
        this.search.searchProducts(text, StorefrontLimits.SEARCH_RESULTS_MAX),
      ]);
      return {
        categories: linksInOrder(structure, categoryIds),
        products: await this.items(
          {
            visibleCategoryIds: visible,
            categoryIds: null,
            productIds,
            featured: false,
            attributes: [],
            priceMin: null,
            priceMax: null,
            inStock: false,
          },
          ProductSort.RELEVANCE,
          1,
          StorefrontLimits.SUGGEST_PRODUCTS,
        ),
      };
    });
  }

  private sortOf(wanted: ProductSort | undefined, hasText: boolean): ProductSort {
    if (wanted === ProductSort.RELEVANCE && !hasText) {
      throw new DomainError(
        ErrorCode.VALIDATION_FAILED,
        'Sorting by relevance needs a search text',
        HttpStatus.BAD_REQUEST,
        [{ field: 'sort', rules: ['isIn'], message: 'Needs a search text' }],
      );
    }
    return wanted ?? (hasText ? ProductSort.RELEVANCE : ProductSort.NEWEST);
  }

  private async items(
    criteria: ListingCriteria,
    sort: ProductSort,
    page: number,
    pageSize: number,
  ): Promise<StoreProductCardDto[]> {
    if (criteria.productIds?.length === 0) return [];
    const params = new SqlParams();
    const offer = offerCte(criteria, params);
    const order =
      sort === ProductSort.RELEVANCE
        ? `array_position(${params.bind(criteria.productIds)}::uuid[], p.id)`
        : ORDER_SQL[sort];
    const rows = (await this.dataSource.query(
      `WITH ${offer}
       SELECT p.id, p.slug, p.name_en, p.name_ur, p.min_price, p.max_price, p.has_stock,
              (SELECT v.compare_at_price FROM product_variants v
                WHERE v.product_id = p.id AND v.status = 'ACTIVE' AND v.deleted_at IS NULL
                ORDER BY v.price, v.compare_at_price DESC NULLS LAST LIMIT 1) AS compare_at_price,
              (SELECT g.image_id FROM product_images g JOIN images i ON i.id = g.image_id
                WHERE g.product_id = p.id AND i.status = 'READY'
                ORDER BY g.sort_order LIMIT 1) AS image_id
         FROM products p
        WHERE p.id IN (SELECT product_id FROM offer WHERE failed = '{}')
        ORDER BY ${order}
        LIMIT ${params.bind(pageSize)} OFFSET ${params.bind((page - 1) * pageSize)}`,
      params.values,
    )) as {
      id: string;
      slug: string;
      name_en: string;
      name_ur: string | null;
      min_price: string;
      max_price: string;
      has_stock: boolean;
      compare_at_price: string | null;
      image_id: string | null;
    }[];
    const images = await this.images.findByIds(
      this.dataSource.manager,
      rows.map((r) => r.image_id),
    );
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      nameEn: r.name_en,
      nameUr: r.name_ur,
      image: toStoreImage(images.get(r.image_id ?? '')),
      minPrice: Number(r.min_price),
      maxPrice: Number(r.max_price),
      compareAtPrice: r.compare_at_price === null ? null : Number(r.compare_at_price),
      inStock: r.has_stock,
    }));
  }

  private async facets(
    criteria: ListingCriteria,
    attributes: readonly StructureAttribute[],
  ): Promise<FacetRows> {
    const params = new SqlParams();
    const offer = offerCte(criteria, params);
    const ids = params.bind(attributes.map((a) => a.id));
    const [row] = (await this.dataSource.query(
      `WITH ${offer},
       used AS (
         SELECT o.product_id, x.attribute_id, x.attribute_value_id, av.numeric_value AS number
           FROM offer o
           JOIN variant_attribute_values x ON x.variant_id = o.variant_id
           JOIN attribute_values av ON av.id = x.attribute_value_id
          WHERE x.attribute_id = ANY(${ids}::uuid[]) AND o.failed <@ ARRAY[x.attribute_id::text]
         UNION
         SELECT o.product_id, s.attribute_id, s.attribute_value_id, s.number_value
           FROM offer o
           JOIN product_specifications s ON s.product_id = o.product_id
          WHERE s.attribute_id = ANY(${ids}::uuid[]) AND o.failed <@ ARRAY[s.attribute_id::text]
       )
       SELECT (SELECT count(DISTINCT product_id)::int FROM offer WHERE failed = '{}') AS total,
              (SELECT count(DISTINCT product_id)::int FROM offer
                WHERE in_stock AND failed <@ '{${STOCK_FILTER}}') AS in_stock,
              (SELECT json_build_object('min', min(price), 'max', max(price)) FROM offer
                WHERE failed <@ '{${PRICE_FILTER}}' HAVING count(*) > 0) AS price,
              (SELECT COALESCE(json_agg(t), '[]') FROM (
                 SELECT attribute_id, attribute_value_id AS value_id,
                        count(DISTINCT product_id)::int AS count
                   FROM used WHERE number IS NULL AND attribute_value_id IS NOT NULL
                  GROUP BY 1, 2) t) AS values,
              (SELECT COALESCE(json_agg(t), '[]') FROM (
                 SELECT attribute_id, number, count(DISTINCT product_id)::int AS count
                   FROM used WHERE number IS NOT NULL
                  GROUP BY 1, 2 ORDER BY 2) t) AS numbers`,
      params.values,
    )) as [FacetRows];
    return row;
  }
}

function toFacet(
  attribute: StructureAttribute,
  rows: FacetRows,
  filter: AttributeFilter | undefined,
): FacetDto | null {
  const { id, code, nameEn, nameUr, type, unit, filterDisplay: display } = attribute;
  const facet = { code, nameEn, nameUr, type, unit, display, values: [], range: null };

  if (type === AttributeType.NUMBER) {
    const found = rows.numbers.filter((n) => n.attribute_id === id);
    if (display === FilterDisplay.RANGE) {
      if (!found.length) return null;
      return { ...facet, range: { min: found[0]!.number, max: found.at(-1)!.number } };
    }
    const selected = new Set(filter && 'numbers' in filter ? filter.numbers : []);
    const counts = new Map([...selected].map((n) => [n, 0]));
    for (const { number, count } of found) counts.set(number, count);
    if (!counts.size) return null;
    return {
      ...facet,
      values: [...counts]
        .sort(([a], [b]) => a - b)
        .map(([number, count]) => {
          const { code: valueCode, label } = numericValueIdentity(number);
          return {
            code: valueCode,
            labelEn: label,
            labelUr: label,
            colorHex: null,
            count,
            selected: selected.has(number),
          };
        }),
    };
  }

  const counts = new Map(
    rows.values.filter((v) => v.attribute_id === id).map((v) => [v.value_id, v.count]),
  );
  const selected = new Set(filter && 'valueIds' in filter ? filter.valueIds : []);
  // A chosen value stays, even at 0, so that it can be taken back.
  const values = attribute.values
    .filter((v) => counts.has(v.id) || selected.has(v.id))
    .map((v) => ({
      code: v.code,
      labelEn: v.labelEn,
      labelUr: v.labelUr,
      colorHex: v.colorHex,
      count: counts.get(v.id) ?? 0,
      selected: selected.has(v.id),
    }));
  return values.length ? { ...facet, values } : null;
}

function linksInOrder(structure: CatalogStructure, ids: readonly string[]) {
  const byId = new Map(structure.categories.map((c) => [c.id, c]));
  return ids.flatMap((id) => {
    const category = byId.get(id);
    return category ? [toCategoryLink(category)] : [];
  });
}
