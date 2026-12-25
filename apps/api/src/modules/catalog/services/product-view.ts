import {
  type ProductIssue,
  type ProductStatus,
  type StockLevel,
  type VariantStatus,
} from '@storeapp/shared';
import { type ImageDto } from '../../media/dto/image.dto';
import { type Attribute } from '../entities/attribute.entity';
import { type Product } from '../entities/product.entity';

export interface SpecificationView {
  attributeId: string;
  /** SELECT and COLOR_SWATCH. */
  valueIds: string[];
  textEn: string | null;
  textUr: string | null;
  numberValue: number | null;
}

export interface VariantValueView {
  attributeId: string;
  valueId: string;
  labelEn: string;
  labelUr: string | null;
  colorHex: string | null;
}

export interface VariantView {
  id: string;
  sku: string;
  barcode: string | null;
  /** In the order of the product's axes. */
  values: VariantValueView[];
  price: number;
  compareAtPrice: number | null;
  stock: number;
  lowStockThreshold: number | null;
  weightGrams: number | null;
  status: VariantStatus;
  imageIds: string[];
  version: number;
}

export type ProductView = Pick<
  Product,
  | 'id'
  | 'slug'
  | 'primaryCategoryId'
  | 'nameEn'
  | 'nameUr'
  | 'shortDescriptionEn'
  | 'shortDescriptionUr'
  | 'descriptionEn'
  | 'descriptionUr'
  | 'seoTitleEn'
  | 'seoTitleUr'
  | 'seoDescriptionEn'
  | 'seoDescriptionUr'
  | 'status'
  | 'urduComplete'
  | 'publishedAt'
  | 'isFeatured'
  | 'isReturnable'
  | 'minPrice'
  | 'maxPrice'
  | 'hasStock'
  | 'version'
  | 'createdAt'
  | 'updatedAt'
> & {
  categoryIds: string[];
  /** What is left to do before it may be published. */
  issues: ProductIssue[];
  axes: Attribute[];
  specifications: SpecificationView[];
  images: ImageDto[];
  variants: VariantView[];
};

export interface ProductSummaryView {
  id: string;
  slug: string;
  nameEn: string;
  nameUr: string | null;
  status: ProductStatus;
  urduComplete: boolean;
  isFeatured: boolean;
  category: { id: string; nameEn: string; nameUr: string | null };
  image: ImageDto | null;
  minPrice: number | null;
  maxPrice: number | null;
  variantCount: number;
  stock: number;
  /** Of its most urgent active variant; null without active variants. */
  stockLevel: StockLevel | null;
  updatedAt: Date;
}
