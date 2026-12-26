import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaModule } from '../media/media.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SearchModule } from '../search/search.module';
import { AttributeValue } from './entities/attribute-value.entity';
import { Attribute } from './entities/attribute.entity';
import { CategoryAttribute } from './entities/category-attribute.entity';
import { Category } from './entities/category.entity';
import { ProductCategory } from './entities/product-category.entity';
import { ProductImage } from './entities/product-image.entity';
import { ProductSpecification } from './entities/product-specification.entity';
import { ProductVariantAxis } from './entities/product-variant-axis.entity';
import { ProductVariant } from './entities/product-variant.entity';
import { Product } from './entities/product.entity';
import { VariantAttributeValue } from './entities/variant-attribute-value.entity';
import { VariantImage } from './entities/variant-image.entity';
import { AttributesService } from './services/attributes.service';
import { CategoriesService } from './services/categories.service';
import { CategoryAttributesService } from './services/category-attributes.service';
import { ProductAttributesService } from './services/product-attributes.service';
import { ProductRecordsService } from './services/product-records.service';
import { ProductVariantsService } from './services/product-variants.service';
import { ProductsService } from './services/products.service';
import { VariantOffersService } from './services/variant-offers.service';

const SERVICES = [
  CategoriesService,
  CategoryAttributesService,
  AttributesService,
  ProductsService,
  ProductAttributesService,
  ProductVariantsService,
  VariantOffersService,
];

/** Categories, attributes, products and variants (docs/02-data-model.md §4). */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Category,
      Attribute,
      AttributeValue,
      CategoryAttribute,
      Product,
      ProductCategory,
      ProductVariantAxis,
      ProductSpecification,
      ProductImage,
      ProductVariant,
      VariantAttributeValue,
      VariantImage,
    ]),
    MediaModule,
    InventoryModule,
    SearchModule,
  ],
  providers: [...SERVICES, ProductRecordsService],
  exports: SERVICES,
})
export class CatalogModule {}
