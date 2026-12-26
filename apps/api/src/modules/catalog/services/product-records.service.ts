import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AttributeRole,
  ErrorCode,
  isUrduComplete,
  type ProductIssue,
  ProductIssueCode,
  productIssues,
  ProductStatus,
  VariantStatus,
} from '@storeapp/shared';
import type { EntityManager } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { ImagesService } from '../../media/services/images.service';
import { SearchService } from '../../search/search.service';
import { ProductCategory } from '../entities/product-category.entity';
import { ProductImage } from '../entities/product-image.entity';
import { ProductSpecification } from '../entities/product-specification.entity';
import { ProductVariantAxis } from '../entities/product-variant-axis.entity';
import { ProductVariant } from '../entities/product-variant.entity';
import { Product } from '../entities/product.entity';
import { ProductChangedEvent } from '../events/catalog.events';
import { lockCatalogStructureShared, versionConflict } from './catalog-rules';
import { CategoryAttributesService } from './category-attributes.service';
import { type ProductView, type SpecificationView, type VariantView } from './product-view';

export interface ProductEdit {
  tx: Tx;
  manager: EntityManager;
  product: Product;
  /** Not deleted, by position. Locked, as the product is. */
  variants: ProductVariant[];
}

export interface EditOptions {
  /** The product version the caller loaded; left out when only variants change. */
  version?: number;
  actorId: string;
}

/**
 * What every product change has in common: locking, keeping the derived columns right and
 * keeping a published product publishable.
 */
@Injectable()
export class ProductRecordsService {
  constructor(
    private readonly tx: TransactionService,
    private readonly categoryAttributes: CategoryAttributesService,
    private readonly images: ImagesService,
    private readonly search: SearchService,
  ) {}

  /**
   * Runs `work` on a locked product and returns the result. With `version`, the product's
   * version goes up even when only its rows in other tables changed.
   *
   * A published product must stay publishable. Only problems this edit adds are refused:
   * when its category gained a required attribute, a price can still be corrected.
   */
  edit(
    id: string,
    { version, actorId }: EditOptions,
    work: (edit: ProductEdit) => Promise<void>,
  ): Promise<ProductView> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      await lockCatalogStructureShared(manager);
      const { product, variants } = await this.lock(manager, id);
      if (version !== undefined && product.version !== version) throw versionConflict();
      const before =
        product.status === ProductStatus.PUBLISHED ? await this.issues(manager, product) : null;

      await work({ tx, manager, product, variants });

      const saved = await manager.findOneByOrFail(Product, { id });
      if (version !== undefined && saved.version === version) {
        // Only child rows changed: a stale editor must still notice.
        await manager.query(
          `UPDATE products SET version = version + 1, updated_at = now(), updated_by = $2
            WHERE id = $1`,
          [id, actorId],
        );
      }
      const issues = await this.issues(manager, saved);
      if (before) {
        const known = new Set(before.map(issueKey));
        assertNoIssues(issues.filter((issue) => !known.has(issueKey(issue))));
      }
      await this.refreshDerived(manager, id, isUrduComplete(issues));
      // Drafts too: publishing then has nothing to catch up on.
      await this.search.indexProducts(manager, [id]);
      if (before) tx.publishAfterCommit(new ProductChangedEvent(id));
      return this.view(manager, id);
    });
  }

  /** Variants first, then the product: the lock order of InventoryService. */
  async lock(
    manager: EntityManager,
    id: string,
  ): Promise<{ product: Product; variants: ProductVariant[] }> {
    await manager.query(
      `SELECT 1 FROM product_variants WHERE product_id = $1 AND deleted_at IS NULL
        ORDER BY id FOR UPDATE`,
      [id],
    );
    const product = await manager.findOne(Product, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!product) throw productNotFound();
    // Read after the product is locked: nobody can add or remove variants any more.
    return { product, variants: await this.variants(manager, id) };
  }

  /** What stops this product from being published. */
  async issues(manager: EntityManager, product: Product): Promise<ProductIssue[]> {
    const assigned = await this.categoryAttributes.effective(manager, product.primaryCategoryId);
    const required = (role: AttributeRole) =>
      assigned
        .filter((a) => a.role === role && a.isRequired && a.attribute.isActive)
        .map((a) => a.attributeId);
    const productId = product.id;
    return productIssues({
      product,
      requiredSpecificationIds: required(AttributeRole.SPECIFICATION),
      requiredAxisIds: required(AttributeRole.VARIANT),
      specifications: await manager.findBy(ProductSpecification, { productId }),
      axisIds: (await manager.findBy(ProductVariantAxis, { productId })).map((a) => a.attributeId),
      activeVariantCount: await manager.countBy(ProductVariant, {
        productId,
        status: VariantStatus.ACTIVE,
      }),
    });
  }

  /** Price range, availability and the Urdu flag: SQL, so neither versioned nor audited. */
  async refreshDerived(manager: EntityManager, id: string, urduComplete: boolean): Promise<void> {
    await manager.query(
      `UPDATE products p
          SET min_price = v.min_price, max_price = v.max_price, has_stock = v.has_stock,
              urdu_complete = $2
         FROM (SELECT min(price) AS min_price, max(price) AS max_price,
                      COALESCE(bool_or(stock > 0), false) AS has_stock
                 FROM product_variants
                WHERE product_id = $1 AND status = 'ACTIVE' AND deleted_at IS NULL) v
        WHERE p.id = $1`,
      [id, urduComplete],
    );
  }

  async view(manager: EntityManager, id: string): Promise<ProductView> {
    const product = await manager.findOneBy(Product, { id });
    if (!product) throw productNotFound();
    const axes = await manager.find(ProductVariantAxis, {
      where: { productId: id },
      relations: { attribute: true },
      order: { sortOrder: 'ASC' },
    });
    const gallery = await manager.find(ProductImage, {
      where: { productId: id },
      order: { sortOrder: 'ASC' },
    });
    const images = await this.images.findByIds(
      manager,
      gallery.map((g) => g.imageId),
    );
    const categories = await manager.find(ProductCategory, {
      where: { productId: id },
      order: { categoryId: 'ASC' },
    });
    return {
      id: product.id,
      slug: product.slug,
      primaryCategoryId: product.primaryCategoryId,
      categoryIds: categories.map((c) => c.categoryId),
      nameEn: product.nameEn,
      nameUr: product.nameUr,
      shortDescriptionEn: product.shortDescriptionEn,
      shortDescriptionUr: product.shortDescriptionUr,
      descriptionEn: product.descriptionEn,
      descriptionUr: product.descriptionUr,
      seoTitleEn: product.seoTitleEn,
      seoTitleUr: product.seoTitleUr,
      seoDescriptionEn: product.seoDescriptionEn,
      seoDescriptionUr: product.seoDescriptionUr,
      status: product.status,
      urduComplete: product.urduComplete,
      publishedAt: product.publishedAt,
      isFeatured: product.isFeatured,
      isReturnable: product.isReturnable,
      minPrice: product.minPrice,
      maxPrice: product.maxPrice,
      hasStock: product.hasStock,
      version: product.version,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
      issues: await this.issues(manager, product),
      axes: axes.map((axis) => axis.attribute!),
      specifications: await this.specificationViews(manager, id),
      images: gallery.flatMap((g) => images.get(g.imageId) ?? []),
      variants: await this.variantViews(manager, id),
    };
  }

  variants(manager: EntityManager, productId: string): Promise<ProductVariant[]> {
    return manager.find(ProductVariant, {
      where: { productId },
      order: { position: 'ASC', id: 'ASC' },
    });
  }

  private async specificationViews(
    manager: EntityManager,
    productId: string,
  ): Promise<SpecificationView[]> {
    const rows = await manager.find(ProductSpecification, {
      where: { productId },
      relations: { attributeValue: true },
    });
    rows.sort(
      (a, b) =>
        (a.attributeValue?.sortOrder ?? 0) - (b.attributeValue?.sortOrder ?? 0) ||
        a.id.localeCompare(b.id),
    );
    const byAttribute = new Map<string, SpecificationView>();
    for (const row of rows) {
      const view = byAttribute.get(row.attributeId) ?? {
        attributeId: row.attributeId,
        valueIds: [],
        textEn: row.textEn,
        textUr: row.textUr,
        numberValue: row.numberValue,
      };
      if (row.attributeValueId) view.valueIds.push(row.attributeValueId);
      byAttribute.set(row.attributeId, view);
    }
    return [...byAttribute.values()];
  }

  private async variantViews(manager: EntityManager, productId: string): Promise<VariantView[]> {
    const variants = await this.variants(manager, productId);
    const extras = (await manager.query(
      `SELECT v.id,
              COALESCE((
                SELECT json_agg(json_build_object(
                         'attributeId', x.attribute_id, 'valueId', av.id, 'labelEn', av.label_en,
                         'labelUr', av.label_ur, 'colorHex', av.color_hex)
                         ORDER BY ax.sort_order)
                  FROM variant_attribute_values x
                  JOIN attribute_values av ON av.id = x.attribute_value_id
                  JOIN product_variant_axes ax
                    ON ax.product_id = v.product_id AND ax.attribute_id = x.attribute_id
                 WHERE x.variant_id = v.id), '[]') AS values,
              ARRAY(SELECT i.image_id::text FROM variant_images i
                     WHERE i.variant_id = v.id ORDER BY i.sort_order) AS image_ids
         FROM product_variants v
        WHERE v.product_id = $1 AND v.deleted_at IS NULL`,
      [productId],
    )) as { id: string; values: VariantView['values']; image_ids: string[] }[];
    const byId = new Map(extras.map((e) => [e.id, e]));
    return variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      barcode: v.barcode,
      values: byId.get(v.id)?.values ?? [],
      price: v.price,
      compareAtPrice: v.compareAtPrice,
      stock: v.stock,
      lowStockThreshold: v.lowStockThreshold,
      weightGrams: v.weightGrams,
      status: v.status,
      imageIds: byId.get(v.id)?.image_ids ?? [],
      version: v.version,
    }));
  }
}

const issueKey = (issue: ProductIssue) => [issue.code, issue.field, issue.attributeId].join(':');

const ISSUE_MESSAGES: Record<ProductIssueCode, string> = {
  URDU_REQUIRED: 'Urdu is required',
  SPECIFICATION_REQUIRED: 'This specification is required',
  SPECIFICATION_URDU_REQUIRED: 'Urdu is required for this specification',
  AXIS_REQUIRED: 'This variant attribute is required',
  ACTIVE_VARIANT_REQUIRED: 'An active variant is required',
};

/** The 400 that lists everything still missing for publishing (CLAUDE.md rule 23). */
export function assertNoIssues(issues: ProductIssue[]): void {
  if (!issues.length) return;
  throw new DomainError(
    ErrorCode.PRODUCT_NOT_READY,
    'A published product must be complete',
    HttpStatus.BAD_REQUEST,
    issues.map(({ code, field, attributeId }) => ({
      ...(field && { field }),
      ...(attributeId && { attributeId }),
      rules: [code],
      message: ISSUE_MESSAGES[code],
    })),
  );
}

export function productNotFound(): DomainError {
  return DomainError.notFound('Product not found');
}
