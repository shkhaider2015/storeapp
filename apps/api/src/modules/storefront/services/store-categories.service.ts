import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../core/http/domain-error';
import { type StoreCategoryDetailDto, type StoreCategoryDto } from '../dto/store-category.dto';
import { toCategoryLink, toStoreCategory } from '../storefront.mapper';
import { CatalogCacheService } from './catalog-cache.service';
import { type CatalogStructure, categoryTrail } from './catalog-structure';
import { CatalogStructureService } from './catalog-structure.service';

/** Categories customers can open. */
@Injectable()
export class StoreCategoriesService {
  constructor(
    private readonly structure: CatalogStructureService,
    private readonly cache: CatalogCacheService,
  ) {}

  async list(): Promise<StoreCategoryDto[]> {
    return (await this.load()).categories.map(toStoreCategory);
  }

  async get(slug: string): Promise<StoreCategoryDetailDto> {
    const structure = await this.load();
    const category = structure.categories.find((c) => c.slug === slug);
    if (!category) throw DomainError.notFound('Category not found');
    return {
      ...toStoreCategory(category),
      descriptionEn: category.descriptionEn,
      descriptionUr: category.descriptionUr,
      seoTitleEn: category.seoTitleEn,
      seoTitleUr: category.seoTitleUr,
      seoDescriptionEn: category.seoDescriptionEn,
      seoDescriptionUr: category.seoDescriptionUr,
      ancestors: categoryTrail(structure, category.id).slice(0, -1).map(toCategoryLink),
      children: structure.categories.filter((c) => c.parentId === category.id).map(toStoreCategory),
    };
  }
  private async load(): Promise<CatalogStructure> {
    return this.structure.get(await this.cache.open());
  }
}
