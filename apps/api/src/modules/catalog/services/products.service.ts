import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ActorType,
  AttributeRole,
  ErrorCode,
  ImagePurpose,
  isProductDeletable,
  missingUrduFields,
  PRODUCT_BILINGUAL_FIELDS,
  ProductIssueCode,
  productMachine,
  ProductStatus,
  StatusEntityType,
  StockLevel,
} from '@storeapp/shared';
import { DataSource, type EntityManager, In, Not } from 'typeorm';
import { likeTerm } from '../../../core/database/like';
import { uuidv7 } from '../../../core/database/uuid';
import { DomainError } from '../../../core/http/domain-error';
import { Paginated } from '../../../core/http/paginated';
import { StateMachineService } from '../../../core/state-machine/state-machine.service';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { ImagesService } from '../../media/services/images.service';
import { SearchService } from '../../search/search.service';
import { Category } from '../entities/category.entity';
import { ProductCategory } from '../entities/product-category.entity';
import { ProductImage } from '../entities/product-image.entity';
import { ProductSpecification } from '../entities/product-specification.entity';
import { ProductVariantAxis } from '../entities/product-variant-axis.entity';
import { Product } from '../entities/product.entity';
import { VariantImage } from '../entities/variant-image.entity';
import { ProductChangedEvent } from '../events/catalog.events';
import {
  assignDefined,
  lockCatalogStructureShared,
  takenField,
  versionConflict,
} from './catalog-rules';
import { CategoryAttributesService } from './category-attributes.service';
import { assertNoIssues, type ProductEdit, ProductRecordsService } from './product-records.service';
import { type ProductSummaryView, type ProductView } from './product-view';

export interface ProductListQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: ProductStatus;
  /** Products of this category and everything below it. */
  categoryId?: string;
  missingUrdu?: boolean;
  stock?: StockLevel;
}

export interface ProductContent {
  slug: string;
  primaryCategoryId: string;
  /** Other categories that list it. */
  categoryIds?: string[];
  nameEn: string;
  nameUr?: string | null;
  shortDescriptionEn?: string | null;
  shortDescriptionUr?: string | null;
  descriptionEn?: string | null;
  descriptionUr?: string | null;
  seoTitleEn?: string | null;
  seoTitleUr?: string | null;
  seoDescriptionEn?: string | null;
  seoDescriptionUr?: string | null;
  isFeatured?: boolean;
  isReturnable?: boolean | null;
}

export type UpdateProductInput = Partial<ProductContent> & { version: number };

type ProductEvent = 'PUBLISH' | 'UNPUBLISH' | 'ARCHIVE' | 'RESTORE';

/** Some active variant is at or below its low-stock level, or sold out. */
const HAS_LOW = `EXISTS (
  SELECT 1 FROM product_variants v
   WHERE v.product_id = p.id AND v.status = 'ACTIVE' AND v.deleted_at IS NULL
     AND v.stock <= COALESCE(v.low_stock_threshold, s.low_stock_default))`;

const STOCK_SQL: Record<StockLevel, string> = {
  IN_STOCK: `p.has_stock AND NOT ${HAS_LOW}`,
  LOW: `p.has_stock AND ${HAS_LOW}`,
  OUT: 'NOT p.has_stock',
};

interface SummaryRow {
  id: string;
  slug: string;
  name_en: string;
  name_ur: string | null;
  status: ProductStatus;
  urdu_complete: boolean;
  is_featured: boolean;
  category_id: string;
  category_name_en: string;
  category_name_ur: string | null;
  image_id: string | null;
  min_price: string | null;
  max_price: string | null;
  variant_count: number;
  stock: number;
  active_count: number;
  has_low: boolean;
  has_stock: boolean;
  updated_at: Date;
}

/** Products: content, categories and publishing (`catalog.manage`, docs/02-data-model.md §4). */
@Injectable()
export class ProductsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly stateMachine: StateMachineService,
    private readonly categoryAttributes: CategoryAttributesService,
    private readonly records: ProductRecordsService,
    private readonly images: ImagesService,
    private readonly search: SearchService,
  ) {}

  /** Last edited first. */
  async list(query: ProductListQuery): Promise<Paginated<ProductSummaryView>> {
    const { page, pageSize } = query;
    const where = ['p.deleted_at IS NULL'];
    const params: unknown[] = [];
    const bind = (value: unknown) => `$${params.push(value)}`;
    if (query.status) where.push(`p.status = ${bind(query.status)}`);
    if (query.missingUrdu !== undefined) {
      where.push(`p.urdu_complete = ${bind(!query.missingUrdu)}`);
    }
    if (query.stock) where.push(STOCK_SQL[query.stock]);
    if (query.categoryId) {
      where.push(`EXISTS (
        SELECT 1 FROM categories root
          JOIN categories c ON c.path <@ root.path
         WHERE root.id = ${bind(query.categoryId)}
           AND (c.id = p.primary_category_id
                OR EXISTS (SELECT 1 FROM product_categories x
                            WHERE x.product_id = p.id AND x.category_id = c.id)))`);
    }
    if (query.search) {
      const term = bind(likeTerm(query.search));
      where.push(`(p.name_en ILIKE ${term} OR p.name_ur ILIKE ${term} OR p.slug ILIKE ${term}
        OR EXISTS (SELECT 1 FROM product_variants v
                    WHERE v.product_id = p.id AND v.deleted_at IS NULL AND v.sku ILIKE ${term}))`);
    }
    const from = `FROM products p
      CROSS JOIN (SELECT low_stock_default FROM store_settings LIMIT 1) s
      WHERE ${where.join(' AND ')}`;
    const [{ total }] = (await this.dataSource.query(
      `SELECT count(*)::int AS total ${from}`,
      params,
    )) as [{ total: number }];
    const rows = (await this.dataSource.query(
      `SELECT p.id, p.slug, p.name_en, p.name_ur, p.status, p.urdu_complete, p.is_featured,
              p.min_price, p.max_price, p.has_stock, p.updated_at,
              c.id AS category_id, c.name_en AS category_name_en, c.name_ur AS category_name_ur,
              (SELECT i.image_id FROM product_images i
                WHERE i.product_id = p.id ORDER BY i.sort_order LIMIT 1) AS image_id,
              n.variant_count, n.stock, n.active_count, n.has_low
         FROM (SELECT p.*, s.low_stock_default ${from}
                ORDER BY p.updated_at DESC, p.id DESC
                LIMIT ${bind(pageSize)} OFFSET ${bind((page - 1) * pageSize)}) p
         JOIN categories c ON c.id = p.primary_category_id
         CROSS JOIN LATERAL (
           SELECT count(*)::int AS variant_count,
                  COALESCE(sum(v.stock), 0)::int AS stock,
                  (count(*) FILTER (WHERE v.status = 'ACTIVE'))::int AS active_count,
                  COALESCE(bool_or(v.status = 'ACTIVE'
                    AND v.stock <= COALESCE(v.low_stock_threshold, p.low_stock_default)), false)
                    AS has_low
             FROM product_variants v
            WHERE v.product_id = p.id AND v.deleted_at IS NULL) n
        ORDER BY p.updated_at DESC, p.id DESC`,
      params,
    )) as SummaryRow[];
    const images = await this.images.findByIds(
      this.dataSource.manager,
      rows.map((r) => r.image_id),
    );
    return new Paginated(
      rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        nameEn: row.name_en,
        nameUr: row.name_ur,
        status: row.status,
        urduComplete: row.urdu_complete,
        isFeatured: row.is_featured,
        category: {
          id: row.category_id,
          nameEn: row.category_name_en,
          nameUr: row.category_name_ur,
        },
        image: images.get(row.image_id ?? '') ?? null,
        minPrice: row.min_price === null ? null : Number(row.min_price),
        maxPrice: row.max_price === null ? null : Number(row.max_price),
        variantCount: row.variant_count,
        stock: row.stock,
        stockLevel: summaryLevel(row),
        updatedAt: row.updated_at,
      })),
      { page, pageSize, total },
    );
  }

  get(id: string): Promise<ProductView> {
    return this.records.view(this.dataSource.manager, id);
  }

  create({ categoryIds = [], ...content }: ProductContent, actorId: string): Promise<ProductView> {
    return this.tx.run(async ({ manager }) => {
      await lockCatalogStructureShared(manager);
      await this.assertSlugFree(manager, content.slug);
      await this.assertPrimaryCategory(manager, content.primaryCategoryId);
      const id = uuidv7();
      await manager.save(
        manager.create(Product, {
          ...content,
          id,
          status: ProductStatus.DRAFT,
          urduComplete: missingUrduFields(content, PRODUCT_BILINGUAL_FIELDS).length === 0,
          createdBy: actorId,
          updatedBy: actorId,
        }),
      );
      await this.setExtraCategories(manager, id, content.primaryCategoryId, categoryIds);
      return this.records.view(manager, id);
    });
  }

  update(
    id: string,
    { version, categoryIds, ...changes }: UpdateProductInput,
    actorId: string,
  ): Promise<ProductView> {
    return this.records.edit(id, { version, actorId }, async (edit) => {
      const { manager, product } = edit;
      if (changes.slug !== undefined && changes.slug !== product.slug) {
        await this.assertSlugFree(manager, changes.slug, id);
      }
      const categoryChanged =
        changes.primaryCategoryId !== undefined &&
        changes.primaryCategoryId !== product.primaryCategoryId;
      if (categoryChanged) {
        await this.assertPrimaryCategory(manager, changes.primaryCategoryId!);
        await this.dropForeignAttributes(edit, changes.primaryCategoryId!);
      }
      assignDefined<Product>(product, { ...changes, updatedBy: actorId });
      if (product.status === ProductStatus.PUBLISHED && !product.nameUr) {
        // The database refuses it too, before the check that follows every edit.
        assertNoIssues([
          { code: ProductIssueCode.URDU_REQUIRED, field: 'nameUr', attributeId: null },
        ]);
      }
      await manager.save(product);
      if (categoryIds !== undefined || categoryChanged) {
        const wanted =
          categoryIds ??
          (await manager.findBy(ProductCategory, { productId: id }))
            .map((c) => c.categoryId)
            .filter((c) => c !== product.primaryCategoryId);
        await this.setExtraCategories(manager, id, product.primaryCategoryId, wanted);
      }
    });
  }

  publish(id: string, version: number, actorId: string): Promise<ProductView> {
    return this.changeStatus(id, version, 'PUBLISH', actorId);
  }

  unpublish(id: string, version: number, actorId: string): Promise<ProductView> {
    return this.changeStatus(id, version, 'UNPUBLISH', actorId);
  }

  /** Takes a product off sale for good, keeping it for old orders and reports. */
  archive(id: string, version: number, actorId: string): Promise<ProductView> {
    return this.changeStatus(id, version, 'ARCHIVE', actorId);
  }

  /** Back to a draft. */
  restore(id: string, version: number, actorId: string): Promise<ProductView> {
    return this.changeStatus(id, version, 'RESTORE', actorId);
  }

  /** Soft delete, with its variants. Refused while published or in stock. */
  async remove(id: string, version: number): Promise<void> {
    await this.tx.run(async (tx) => {
      const { manager } = tx;
      const { product, variants } = await this.records.lock(manager, id);
      if (product.version !== version) throw versionConflict();
      if (!isProductDeletable(product.status)) {
        throw DomainError.conflict(ErrorCode.PRODUCT_PUBLISHED, 'Unpublish the product first');
      }
      if (variants.some((v) => v.stock > 0)) {
        throw DomainError.conflict(
          ErrorCode.VARIANT_HAS_STOCK,
          'Bring the stock of every variant to zero first',
        );
      }
      const variantImages = await manager.findBy(VariantImage, {
        variantId: In(variants.map((v) => v.id)),
      });
      const gallery = await manager.findBy(ProductImage, { productId: id });
      // TypeORM clears the keys of removed rows.
      const imageIds = gallery.map((row) => row.imageId);
      if (variantImages.length) await manager.remove(variantImages);
      if (gallery.length) await manager.remove(gallery);
      if (variants.length) await manager.softRemove(variants);
      await manager.softRemove(product);
      for (const imageId of imageIds) await this.images.release(tx, imageId);
    });
  }

  /** Replaces the gallery; the first image is the one shown in listings. */
  setImages(
    id: string,
    version: number,
    imageIds: string[],
    actorId: string,
  ): Promise<ProductView> {
    return this.records.edit(
      id,
      { version, actorId },
      async ({ tx, manager, product, variants }) => {
        const current = await manager.findBy(ProductImage, { productId: product.id });
        const byImage = new Map(current.map((row) => [row.imageId, row]));
        for (const [sortOrder, imageId] of imageIds.entries()) {
          const row = byImage.get(imageId);
          if (row?.sortOrder === sortOrder) continue;
          if (!row) {
            await this.images.attach(
              manager,
              imageId,
              ImagePurpose.CATALOG,
              `imageIds.${sortOrder}`,
            );
          }
          await manager.save(
            Object.assign(row ?? manager.create(ProductImage, { productId: product.id, imageId }), {
              sortOrder,
            }),
          );
        }
        const wanted = new Set(imageIds);
        const removed = current.filter((row) => !wanted.has(row.imageId));
        if (!removed.length) return;
        const removedIds = removed.map((row) => row.imageId);
        const ofVariants = await manager.findBy(VariantImage, {
          variantId: In(variants.map((v) => v.id)),
          imageId: In(removedIds),
        });
        if (ofVariants.length) await manager.remove(ofVariants);
        await manager.remove(removed);
        for (const imageId of removedIds) await this.images.release(tx, imageId);
      },
    );
  }

  private changeStatus(
    id: string,
    version: number,
    event: ProductEvent,
    actorId: string,
  ): Promise<ProductView> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      await lockCatalogStructureShared(manager);
      const { product } = await this.records.lock(manager, id);
      if (product.version !== version) throw versionConflict();
      const from = product.status;
      if (event === 'PUBLISH' && from === ProductStatus.DRAFT) {
        assertNoIssues(await this.records.issues(manager, product));
        product.publishedAt ??= new Date();
      }
      product.updatedBy = actorId;
      await manager.save(product);
      await this.stateMachine.transition(tx, {
        machine: productMachine,
        entityType: StatusEntityType.PRODUCT,
        target: { table: 'products', id, expectedVersion: product.version },
        from,
        event,
        actor: { type: ActorType.STAFF, id: actorId },
      });
      // Its category may have been renamed or moved while nobody edited the product.
      if (event === 'PUBLISH') await this.search.indexProducts(manager, [id]);
      tx.publishAfterCommit(new ProductChangedEvent(id));
      return this.records.view(manager, id);
    });
  }

  /**
   * On a move to another category: specifications it does not have are dropped, and so are
   * axes while nothing uses them. With variants the axes must exist there too.
   */
  private async dropForeignAttributes(
    { manager, product, variants }: ProductEdit,
    categoryId: string,
  ): Promise<void> {
    const assigned = await this.categoryAttributes.effective(manager, categoryId);
    const roles = new Map(assigned.map((a) => [a.attributeId, a.role]));
    const productId = product.id;
    const axes = (await manager.findBy(ProductVariantAxis, { productId })).filter(
      (axis) => roles.get(axis.attributeId) !== AttributeRole.VARIANT,
    );
    if (axes.length && variants.length) {
      throw DomainError.conflict(
        ErrorCode.PRODUCT_HAS_VARIANTS,
        'The variants use attributes this category does not have',
        axes.map(({ attributeId }) => ({ field: 'primaryCategoryId', attributeId })),
      );
    }
    if (axes.length) await manager.remove(axes);
    const specifications = (await manager.findBy(ProductSpecification, { productId })).filter(
      (s) => roles.get(s.attributeId) !== AttributeRole.SPECIFICATION,
    );
    if (specifications.length) await manager.remove(specifications);
  }

  private async assertSlugFree(manager: EntityManager, slug: string, exceptId?: string) {
    const taken = await manager.existsBy(Product, {
      slug,
      ...(exceptId && { id: Not(exceptId) }),
    });
    if (taken) throw takenField('slug', 'Another product uses this slug');
  }

  /** A category without subcategories: those hold the products, not their parent. */
  private async assertPrimaryCategory(manager: EntityManager, id: string): Promise<void> {
    if (!(await manager.existsBy(Category, { id }))) {
      throw DomainError.invalidField('primaryCategoryId', 'exists', 'The category does not exist');
    }
    if (await manager.existsBy(Category, { parentId: id })) {
      throw DomainError.invalidField(
        'primaryCategoryId',
        'leafCategory',
        'Choose a category without subcategories',
      );
    }
  }

  private async setExtraCategories(
    manager: EntityManager,
    productId: string,
    primaryCategoryId: string,
    categoryIds: string[],
  ): Promise<void> {
    if (categoryIds.includes(primaryCategoryId)) {
      throw DomainError.invalidField(
        'categoryIds',
        'notPrimary',
        'The main category already lists the product',
      );
    }
    if (
      categoryIds.length &&
      (await manager.countBy(Category, { id: In(categoryIds) })) !== categoryIds.length
    ) {
      throw DomainError.invalidField('categoryIds', 'exists', 'A category does not exist');
    }
    const current = await manager.findBy(ProductCategory, { productId });
    const removed = current.filter((c) => !categoryIds.includes(c.categoryId));
    if (removed.length) await manager.remove(removed);
    const known = new Set(current.map((c) => c.categoryId));
    const added = categoryIds.filter((id) => !known.has(id));
    if (added.length) {
      await manager.save(
        added.map((categoryId) => manager.create(ProductCategory, { productId, categoryId })),
      );
    }
  }
}

function summaryLevel(row: SummaryRow): StockLevel | null {
  if (!row.active_count) return null;
  if (!row.has_stock) return StockLevel.OUT;
  return row.has_low ? StockLevel.LOW : StockLevel.IN_STOCK;
}
