import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaModule } from '../media/media.module';
import { AttributeValue } from './entities/attribute-value.entity';
import { Attribute } from './entities/attribute.entity';
import { CategoryAttribute } from './entities/category-attribute.entity';
import { Category } from './entities/category.entity';
import { AttributesService } from './services/attributes.service';
import { CategoriesService } from './services/categories.service';
import { CategoryAttributesService } from './services/category-attributes.service';

/** Categories and attributes (docs/02-data-model.md §4); products join in Phase 7. */
@Module({
  imports: [
    TypeOrmModule.forFeature([Category, Attribute, AttributeValue, CategoryAttribute]),
    MediaModule,
  ],
  providers: [CategoriesService, CategoryAttributesService, AttributesService],
  exports: [CategoriesService, CategoryAttributesService, AttributesService],
})
export class CatalogModule {}
