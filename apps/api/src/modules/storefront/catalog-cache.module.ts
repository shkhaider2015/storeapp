import { Module } from '@nestjs/common';
import { WebCacheModule } from '../web-cache/web-cache.module';
import { CatalogCacheListener } from './services/catalog-cache.listener';
import { CatalogCacheService } from './services/catalog-cache.service';

/**
 * Keeps the cached catalog fresh. Events stay in the process that made the change, so
 * every process that changes the catalog or its images imports this (api, worker, seeds).
 */
@Module({
  imports: [WebCacheModule],
  providers: [CatalogCacheService, CatalogCacheListener],
  exports: [CatalogCacheService],
})
export class CatalogCacheModule {}
