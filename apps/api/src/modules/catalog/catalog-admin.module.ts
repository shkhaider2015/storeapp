import { Module } from '@nestjs/common';
import { CatalogModule } from './catalog.module';
import { AdminAttributesController } from './controllers/admin-attributes.controller';
import { AdminCategoriesController } from './controllers/admin-categories.controller';
import { AdminProductsController } from './controllers/admin-products.controller';

/** `/admin/categories`, `/admin/attributes` and `/admin/products` (api process only). */
@Module({
  imports: [CatalogModule],
  controllers: [AdminCategoriesController, AdminAttributesController, AdminProductsController],
})
export class CatalogAdminModule {}
