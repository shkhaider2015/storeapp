import { ImageStatus } from '@storeapp/shared';
import { type ImageDto } from '../media/dto/image.dto';
import { type StoreCategoryDto, type StoreCategoryLinkDto } from './dto/store-category.dto';
import { type StoreImageDto } from './dto/store-image.dto';
import { type StructureCategory } from './services/catalog-structure';

/** Null until its renditions exist. */
export function toStoreImage(image: ImageDto | null | undefined): StoreImageDto | null {
  if (!image || image.status !== ImageStatus.READY) return null;
  const { id, altEn, altUr, blurDataUrl, renditions } = image;
  return { id, altEn, altUr, blurDataUrl, renditions };
}

export function toCategoryLink(c: StructureCategory): StoreCategoryLinkDto {
  return { id: c.id, slug: c.slug, nameEn: c.nameEn, nameUr: c.nameUr };
}

export function toStoreCategory(c: StructureCategory): StoreCategoryDto {
  return { ...toCategoryLink(c), parentId: c.parentId, image: c.image };
}
