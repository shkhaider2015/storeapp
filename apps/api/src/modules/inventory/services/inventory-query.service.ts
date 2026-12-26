import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  type ActorType,
  type InventoryMovementType,
  type ProductStatus,
  StockLevel,
  stockLevel,
  type VariantStatus,
} from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { CursorPage, Paginated } from '../../../core/http/paginated';
import { likeTerm } from '../../../core/database/like';

export interface InventoryListQuery {
  page: number;
  pageSize: number;
  search?: string;
  level?: StockLevel;
}

export interface InventoryValueView {
  labelEn: string;
  labelUr: string | null;
  unit: string | null;
}

export interface InventoryItemView {
  variantId: string;
  sku: string;
  barcode: string | null;
  variantStatus: VariantStatus;
  product: { id: string; nameEn: string; nameUr: string | null; status: ProductStatus };
  values: InventoryValueView[];
  stock: number;
  /** Sold, but still on the shelf: of orders the courier does not have yet. */
  committed: number;
  /** What a count of the shelf should find: stock + committed. */
  onHand: number;
  /** The level that applies: the variant's own, or the store's default. */
  lowStockThreshold: number;
  level: StockLevel;
}

export interface MovementView {
  id: string;
  type: InventoryMovementType;
  quantityDelta: number;
  stockAfter: number;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  actorType: ActorType;
  /** Staff name, resolved for staff actors. */
  actorName: string | null;
  createdAt: Date;
}

interface ItemRow {
  variant_id: string;
  sku: string;
  barcode: string | null;
  variant_status: VariantStatus;
  stock: number;
  committed: number;
  on_hand: number;
  threshold: number;
  product_id: string;
  name_en: string;
  name_ur: string | null;
  product_status: ProductStatus;
  values: InventoryValueView[];
}

const FROM = `
  FROM product_variants v
  JOIN products p ON p.id = v.product_id
  CROSS JOIN (SELECT low_stock_default FROM store_settings LIMIT 1) s`;
const THRESHOLD = `COALESCE(v.low_stock_threshold, s.low_stock_default)`;

const LEVEL_SQL: Record<StockLevel, string> = {
  IN_STOCK: `v.stock > ${THRESHOLD} AND v.stock > 0`,
  LOW: `v.stock > 0 AND v.stock <= ${THRESHOLD}`,
  OUT: 'v.stock = 0',
};

/** Read side of the stock (`inventory.view`). */
@Injectable()
export class InventoryQueryService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Every variant of products that are not archived, by product name. */
  async list({
    page,
    pageSize,
    search,
    level,
  }: InventoryListQuery): Promise<Paginated<InventoryItemView>> {
    const where = [`v.deleted_at IS NULL`, `p.status <> 'ARCHIVED'`];
    const params: unknown[] = [];
    if (level) where.push(LEVEL_SQL[level]);
    if (search) {
      params.push(likeTerm(search));
      const n = `$${params.length}`;
      where.push(
        `(v.sku ILIKE ${n} OR v.barcode ILIKE ${n} OR p.name_en ILIKE ${n} OR p.name_ur ILIKE ${n})`,
      );
    }
    const condition = where.join(' AND ');
    const [{ total }] = (await this.dataSource.query(
      `SELECT count(*)::int AS total ${FROM} WHERE ${condition}`,
      params,
    )) as [{ total: number }];
    const rows = (await this.dataSource.query(
      `${itemSql(condition)} ORDER BY p.name_en, p.id, v.position, v.id
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    )) as ItemRow[];
    return new Paginated(rows.map(toItem), { page, pageSize, total });
  }

  async get(variantId: string): Promise<InventoryItemView> {
    const [row] = (await this.dataSource.query(itemSql('v.id = $1 AND v.deleted_at IS NULL'), [
      variantId,
    ])) as ItemRow[];
    if (!row) throw DomainError.notFound('Variant not found');
    return toItem(row);
  }

  /** A variant's movements, newest first. The cursor is the last id seen. */
  async movements(
    variantId: string,
    limit: number,
    cursor?: string,
  ): Promise<CursorPage<MovementView>> {
    await this.get(variantId);
    const params: unknown[] = [variantId, limit + 1];
    if (cursor) params.push(cursor);
    const rows = (await this.dataSource.query(
      `SELECT m.id::text AS id, m.type, m.quantity_delta AS "quantityDelta",
              m.stock_after AS "stockAfter", m.reason, m.reference_type AS "referenceType",
              m.reference_id AS "referenceId", m.actor_type AS "actorType",
              u.full_name AS "actorName", m.created_at AS "createdAt"
         FROM inventory_movements m
         LEFT JOIN staff_users u ON m.actor_type = 'STAFF' AND u.id = m.actor_id
        WHERE m.variant_id = $1 ${cursor ? 'AND m.id < $3::bigint' : ''}
        ORDER BY m.id DESC
        LIMIT $2`,
      params,
    )) as MovementView[];
    const page = rows.slice(0, limit);
    return new CursorPage(page, rows.length > limit ? page[page.length - 1]!.id : null);
  }
}

function itemSql(condition: string): string {
  return `
    SELECT v.id AS variant_id, v.sku, v.barcode, v.status AS variant_status, v.stock,
           held.committed, held.on_hand,
           ${THRESHOLD} AS threshold, p.id AS product_id, p.name_en, p.name_ur,
           p.status AS product_status,
           COALESCE((
             SELECT json_agg(json_build_object(
                      'labelEn', av.label_en, 'labelUr', av.label_ur, 'unit', a.unit)
                      ORDER BY x.sort_order)
               FROM variant_attribute_values vv
               JOIN attribute_values av ON av.id = vv.attribute_value_id
               JOIN attributes a ON a.id = vv.attribute_id
               LEFT JOIN product_variant_axes x
                      ON x.product_id = v.product_id AND x.attribute_id = vv.attribute_id
              WHERE vv.variant_id = v.id), '[]') AS values
    ${FROM}
    JOIN v_variant_stock held ON held.variant_id = v.id
   WHERE ${condition}`;
}

function toItem(row: ItemRow): InventoryItemView {
  return {
    variantId: row.variant_id,
    sku: row.sku,
    barcode: row.barcode,
    variantStatus: row.variant_status,
    product: {
      id: row.product_id,
      nameEn: row.name_en,
      nameUr: row.name_ur,
      status: row.product_status,
    },
    values: row.values,
    stock: row.stock,
    committed: row.committed,
    onHand: row.on_hand,
    lowStockThreshold: row.threshold,
    level: stockLevel(row.stock, row.threshold, row.threshold),
  };
}
