import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { MediaModule } from '../media/media.module';
import { SearchModule } from '../search/search.module';
import { CatalogCacheModule } from './catalog-cache.module';
import { StoreCatalogController } from './controllers/store-catalog.controller';
import { CatalogStructureService } from './services/catalog-structure.service';
import { StoreCategoriesService } from './services/store-categories.service';
import { StoreListingService } from './services/store-listing.service';
import { StoreProductsService } from './services/store-products.service';

/** The public catalog, `/store/*` (api only). Reads only; `catalog` owns the data. */
@Module({
  imports: [CatalogModule, MediaModule, SearchModule, CatalogCacheModule],
  controllers: [StoreCatalogController],
  providers: [
    CatalogStructureService,
    StoreCategoriesService,
    StoreListingService,
    StoreProductsService,
  ],
})
export class StorefrontModule {}
