import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { bigintNumber } from '../../../core/database/transformers';
import { type ImageDto } from '../../media/dto/image.dto';
import { ImagesService } from '../../media/services/images.service';

/** The value a variant has on one axis, e.g. Size: M. */
export interface VariantOption {
  nameEn: string;
  nameUr: string | null;
  labelEn: string;
  labelUr: string | null;
  unit: string | null;
}

/** A variant as it is sold right now. Money values are paisa. */
export interface VariantOffer {
  variantId: string;
  productId: string;
  sku: string;
  slug: string;
  nameEn: string;
  nameUr: string | null;
  /** In axis order. */
  options: VariantOption[];
  /** Its own first picture, or the product's. */
  image: ImageDto | null;
  price: number;
  compareAtPrice: number | null;
  stock: number;
  /** Active, of a published product in a visible category. */
  forSale: boolean;
  isReturnable: boolean;
  /** Every category that lists the product, with all the categories above them. */
  categoryIds: string[];
}

interface OfferRow {
  variant_id: string;
  product_id: string;
  sku: string;
  slug: string;
  name_en: string;
  name_ur: string | null;
  price: string;
  compare_at_price: string | null;
  stock: number;
  for_sale: boolean;
  is_returnable: boolean;
  category_ids: string[];
  image_id: string | null;
  options: VariantOption[];
}

/** Live prices, stock and availability of variants, for carts and orders. Never cached. */
@Injectable()
export class VariantOffersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly images: ImagesService,
  ) {}

  /** By variant id. Deleted variants are found too, as not for sale; unknown ids are absent. */
  async find(
    variantIds: readonly string[],
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Map<string, VariantOffer>> {
    if (!variantIds.length) return new Map();
    const rows = (await manager.query(
      `SELECT v.id AS variant_id, v.product_id, v.sku, p.slug, p.name_en, p.name_ur,
              v.price, v.compare_at_price, v.stock,
              (v.status = 'ACTIVE' AND v.deleted_at IS NULL
                AND p.status = 'PUBLISHED' AND p.deleted_at IS NULL
                AND main.visible) AS for_sale,
              COALESCE(p.is_returnable, main.returnable, true) AS is_returnable,
              listed.category_ids,
              COALESCE(
                (SELECT i.image_id FROM variant_images i
                  WHERE i.variant_id = v.id ORDER BY i.sort_order LIMIT 1),
                (SELECT i.image_id FROM product_images i
                  WHERE i.product_id = p.id ORDER BY i.sort_order LIMIT 1)) AS image_id,
              COALESCE(chosen.options, '[]') AS options
         FROM product_variants v
         JOIN products p ON p.id = v.product_id
         JOIN categories c ON c.id = p.primary_category_id
         CROSS JOIN LATERAL (
           SELECT bool_and(a.status = 'PUBLISHED' AND a.is_active AND a.deleted_at IS NULL) AS visible,
                  (array_agg(a.is_returnable ORDER BY a.depth DESC)
                    FILTER (WHERE a.is_returnable IS NOT NULL))[1] AS returnable
             FROM categories a WHERE a.path @> c.path) main
         CROSS JOIN LATERAL (
           SELECT array_agg(DISTINCT a.id::text) AS category_ids
             FROM categories l
             JOIN categories a ON a.path @> l.path
            WHERE l.id = c.id
               OR l.id IN (SELECT x.category_id FROM product_categories x
                            WHERE x.product_id = p.id)) listed
         LEFT JOIN LATERAL (
           SELECT json_agg(json_build_object(
                    'nameEn', a.name_en, 'nameUr', a.name_ur, 'unit', a.unit,
                    'labelEn', av.label_en, 'labelUr', av.label_ur) ORDER BY x.sort_order) AS options
             FROM variant_attribute_values vv
             JOIN product_variant_axes x
               ON x.product_id = p.id AND x.attribute_id = vv.attribute_id
             JOIN attributes a ON a.id = vv.attribute_id
             JOIN attribute_values av ON av.id = vv.attribute_value_id
            WHERE vv.variant_id = v.id) chosen ON true
        WHERE v.id = ANY($1::uuid[])`,
      [variantIds],
    )) as OfferRow[];
    const images = await this.images.findByIds(
      manager,
      rows.map((r) => r.image_id),
    );
    return new Map(
      rows.map((row) => [
        row.variant_id,
        {
          variantId: row.variant_id,
          productId: row.product_id,
          sku: row.sku,
          slug: row.slug,
          nameEn: row.name_en,
          nameUr: row.name_ur,
          options: row.options,
          image: (row.image_id && images.get(row.image_id)) || null,
          price: bigintNumber.from(row.price) as number,
          compareAtPrice: bigintNumber.from(row.compare_at_price) as number | null,
          stock: row.stock,
          forSale: row.for_sale,
          isReturnable: row.is_returnable,
          categoryIds: row.category_ids,
        },
      ]),
    );
  }
}
