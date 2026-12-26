import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AttributeValue } from '../../catalog/entities/attribute-value.entity';
import { Attribute } from '../../catalog/entities/attribute.entity';
import { CategoryAttribute } from '../../catalog/entities/category-attribute.entity';
import { CategoriesService } from '../../catalog/services/categories.service';
import { toStoreImage } from '../storefront.mapper';
import { type CatalogSnapshot } from './catalog-cache.service';
import { type CatalogStructure } from './catalog-structure';

const TTL_SECONDS = 600;

/** The visible category tree with its attributes, from the cache. */
@Injectable()
export class CatalogStructureService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly categories: CategoriesService,
  ) {}

  get(cache: CatalogSnapshot): Promise<CatalogStructure> {
    return cache.getOrLoad('structure', TTL_SECONDS, () => this.load());
  }

  private async load(): Promise<CatalogStructure> {
    const { manager } = this.dataSource;
    const [categories, assignments, attributes, values] = await Promise.all([
      this.categories.list(),
      manager.find(CategoryAttribute, { order: { sortOrder: 'ASC' } }),
      manager.find(Attribute, {
        where: { isActive: true },
        order: { sortOrder: 'ASC', nameEn: 'ASC' },
      }),
      manager.find(AttributeValue, { order: { sortOrder: 'ASC', id: 'ASC' } }),
    ]);
    const valuesOf = Map.groupBy(values, (v) => v.attributeId);
    const assignmentsOf = Map.groupBy(assignments, (a) => a.categoryId);
    return {
      categories: categories
        .filter((c) => c.visible)
        .map((c) => ({
          id: c.id,
          parentId: c.parentId,
          slug: c.slug,
          nameEn: c.nameEn,
          nameUr: c.nameUr,
          descriptionEn: c.descriptionEn,
          descriptionUr: c.descriptionUr,
          seoTitleEn: c.seoTitleEn,
          seoTitleUr: c.seoTitleUr,
          seoDescriptionEn: c.seoDescriptionEn,
          seoDescriptionUr: c.seoDescriptionUr,
          image: toStoreImage(c.image),
          returnable: c.effectiveReturnable,
          updatedAt: c.updatedAt.toISOString(),
          assignments: (assignmentsOf.get(c.id) ?? []).map((a) => ({
            attributeId: a.attributeId,
            isFilterable: a.isFilterable,
          })),
        })),
      attributes: attributes.map((a) => ({
        id: a.id,
        code: a.code,
        nameEn: a.nameEn,
        nameUr: a.nameUr,
        type: a.type,
        unit: a.unit,
        filterDisplay: a.filterDisplay,
        values: (valuesOf.get(a.id) ?? []).map((v) => ({
          id: v.id,
          code: v.code,
          labelEn: v.labelEn,
          labelUr: v.labelUr,
          colorHex: v.colorHex,
        })),
      })),
    };
  }
}
