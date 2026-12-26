import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { CatalogLimits, Patterns, ProductStatus, VariantStatus } from '@storeapp/shared';
import { DataSource, In } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { ProductImage } from '../../catalog/entities/product-image.entity';
import { ProductSpecification } from '../../catalog/entities/product-specification.entity';
import { ProductVariantAxis } from '../../catalog/entities/product-variant-axis.entity';
import { ProductVariant } from '../../catalog/entities/product-variant.entity';
import { Product } from '../../catalog/entities/product.entity';
import { VariantAttributeValue } from '../../catalog/entities/variant-attribute-value.entity';
import { VariantImage } from '../../catalog/entities/variant-image.entity';
import { ImagesService } from '../../media/services/images.service';
import {
  type SitemapDto,
  type StoreAxisDto,
  type StoreProductDto,
  type StoreSpecificationDto,
  type StoreSpecificationTextDto,
} from '../dto/store-product.dto';
import { toCategoryLink, toStoreImage } from '../storefront.mapper';
import { CatalogCacheService } from './catalog-cache.service';
import { attributeOrder, type CatalogStructure, categoryTrail } from './catalog-structure';
import { CatalogStructureService } from './catalog-structure.service';

const TTL_SECONDS = 600;

/** Published products as customers see them. */
@Injectable()
export class StoreProductsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly structure: CatalogStructureService,
    private readonly images: ImagesService,
    private readonly cache: CatalogCacheService,
  ) {}

  async get(slug: string): Promise<StoreProductDto> {
    if (!Patterns.SLUG.test(slug) || slug.length > CatalogLimits.SLUG_MAX) throw notFound();
    const cache = await this.cache.open();
    const structure = await this.structure.get(cache);
    // Null is cached too, so a dead link does not reach the database every time.
    const product = await cache.getOrLoad(`product:${slug}`, TTL_SECONDS, () =>
      this.load(slug, structure),
    );
    if (!product) throw notFound();
    return product;
  }

  /** Every page of the catalog. */
  async sitemap(): Promise<SitemapDto> {
    const cache = await this.cache.open();
    const { categories } = await this.structure.get(cache);
    return cache.getOrLoad('sitemap', TTL_SECONDS, async () => ({
      categories: categories.map(({ slug, updatedAt }) => ({ slug, updatedAt })),
      products: (
        await this.dataSource.manager.find(Product, {
          select: { id: true, slug: true, updatedAt: true },
          where: {
            status: ProductStatus.PUBLISHED,
            primaryCategoryId: In(categories.map((c) => c.id)),
          },
          order: { publishedAt: 'DESC' },
        })
      ).map((p) => ({ slug: p.slug, updatedAt: p.updatedAt.toISOString() })),
    }));
  }

  private async load(slug: string, structure: CatalogStructure): Promise<StoreProductDto | null> {
    const { manager } = this.dataSource;
    const product = await manager.findOneBy(Product, { slug, status: ProductStatus.PUBLISHED });
    if (!product) return null;
    const trail = categoryTrail(structure, product.primaryCategoryId);
    const category = trail.at(-1);
    if (!category) return null;

    const productId = product.id;
    const variants = await manager.find(ProductVariant, {
      where: { productId, status: VariantStatus.ACTIVE },
      order: { position: 'ASC', id: 'ASC' },
    });
    const variantIds = variants.map((v) => v.id);
    const [axes, chosen, gallery, variantImages, specifications] = await Promise.all([
      manager.find(ProductVariantAxis, {
        where: { productId },
        relations: { attribute: true },
        order: { sortOrder: 'ASC' },
      }),
      manager.find(VariantAttributeValue, {
        where: { variantId: In(variantIds) },
        relations: { attributeValue: true },
      }),
      manager.find(ProductImage, { where: { productId }, order: { sortOrder: 'ASC' } }),
      manager.find(VariantImage, {
        where: { variantId: In(variantIds) },
        order: { sortOrder: 'ASC' },
      }),
      manager.find(ProductSpecification, {
        where: { productId },
        relations: { attribute: true, attributeValue: true },
      }),
    ]);
    const records = await this.images.findByIds(
      manager,
      gallery.map((g) => g.imageId),
    );
    const images = gallery.flatMap((g) => toStoreImage(records.get(g.imageId)) ?? []);
    const shown = new Set(images.map((i) => i.id));
    const chosenOf = Map.groupBy(chosen, (c) => c.variantId);
    const imagesOf = Map.groupBy(variantImages, (i) => i.variantId);

    return {
      id: product.id,
      slug: product.slug,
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
      breadcrumbs: trail.map(toCategoryLink),
      images,
      minPrice: product.minPrice!,
      maxPrice: product.maxPrice!,
      inStock: product.hasStock,
      isReturnable: product.isReturnable ?? category.returnable,
      axes: axes.map(({ attribute, attributeId }): StoreAxisDto => {
        const { code, nameEn, nameUr, type, unit } = attribute!;
        const values = new Map(
          chosen
            .filter((c) => c.attributeId === attributeId)
            .map((c) => [c.attributeValueId, c.attributeValue!]),
        );
        return {
          code,
          nameEn,
          nameUr,
          type,
          unit,
          values: [...values.values()]
            .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
            .map((v) => ({
              id: v.id,
              code: v.code,
              labelEn: v.labelEn,
              labelUr: v.labelUr,
              colorHex: v.colorHex,
            })),
        };
      }),
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        price: v.price,
        compareAtPrice: v.compareAtPrice,
        inStock: v.stock > 0,
        valueIds: axes.map(
          (axis) =>
            chosenOf.get(v.id)!.find((c) => c.attributeId === axis.attributeId)!.attributeValueId,
        ),
        imageIds: (imagesOf.get(v.id) ?? []).map((i) => i.imageId).filter((id) => shown.has(id)),
      })),
      specifications: toSpecifications(specifications, attributeOrder(structure, category.id)),
      updatedAt: product.updatedAt.toISOString(),
    };
  }
}

function notFound(): DomainError {
  return DomainError.notFound('Product not found');
}

/** One entry per attribute that is active, in the category's order. */
function toSpecifications(
  rows: readonly ProductSpecification[],
  order: readonly string[],
): StoreSpecificationDto[] {
  const byAttribute = Map.groupBy(
    rows.filter((r) => r.attribute!.isActive),
    (r) => r.attributeId,
  );
  return order.flatMap((id) => {
    const found = byAttribute.get(id);
    if (!found) return [];
    const { code, nameEn, nameUr, unit } = found[0]!.attribute!;
    const values = found
      .sort((a, b) => (a.attributeValue?.sortOrder ?? 0) - (b.attributeValue?.sortOrder ?? 0))
      .map(toText);
    return [{ code, nameEn, nameUr, unit, values }];
  });
}

function toText(row: ProductSpecification): StoreSpecificationTextDto {
  if (row.attributeValue) return { en: row.attributeValue.labelEn, ur: row.attributeValue.labelUr };
  if (row.numberValue !== null) return { en: String(row.numberValue), ur: String(row.numberValue) };
  return { en: row.textEn!, ur: row.textUr };
}
