import { Module } from '@nestjs/common';
import { CatalogModule } from './catalog.module';
import { AdminAttributesController } from './controllers/admin-attributes.controller';
import { AdminCategoriesController } from './controllers/admin-categories.controller';

/** `/admin/categories` and `/admin/attributes` (api process only). */
@Module({
  imports: [CatalogModule],
  controllers: [AdminCategoriesController, AdminAttributesController],
})
export class CatalogAdminModule {}
