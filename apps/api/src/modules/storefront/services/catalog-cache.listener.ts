import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { WebCacheTag } from '@storeapp/shared';
import { DataSource } from 'typeorm';
import {
  CatalogStructureChangedEvent,
  ProductChangedEvent,
} from '../../catalog/events/catalog.events';
import { AvailabilityChangedEvent } from '../../inventory/events/inventory.events';
import { ImageChangedEvent } from '../../media/events/image.events';
import { WebCacheService } from '../../web-cache/web-cache.service';
import { CatalogCacheService } from './catalog-cache.service';

/** Refreshes our cache first, then asks the web to refresh its own from it. */
@Injectable()
export class CatalogCacheListener {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly cache: CatalogCacheService,
    private readonly webCache: WebCacheService,
  ) {}

  @OnEvent(ProductChangedEvent.NAME)
  onProduct(): Promise<void> {
    return this.productsChanged();
  }

  @OnEvent(AvailabilityChangedEvent.NAME)
  onAvailability(): Promise<void> {
    return this.productsChanged();
  }

  /** Product pages and listings show categories and attributes too: they carry this tag. */
  @OnEvent(CatalogStructureChangedEvent.NAME)
  async onStructure(): Promise<void> {
    await this.cache.invalidate();
    await this.webCache.expire([WebCacheTag.CATEGORIES]);
  }

  @OnEvent(ImageChangedEvent.NAME)
  async onImage({ imageId }: ImageChangedEvent): Promise<void> {
    const [used] = (await this.dataSource.query(
      `SELECT EXISTS (SELECT 1 FROM product_images WHERE image_id = $1) AS product,
              EXISTS (SELECT 1 FROM categories WHERE image_id = $1) AS category`,
      [imageId],
    )) as { product: boolean; category: boolean }[];
    if (used!.category) await this.onStructure();
    if (used!.product) await this.productsChanged();
  }

  private async productsChanged(): Promise<void> {
    await this.cache.invalidate();
    await this.webCache.expire([WebCacheTag.PRODUCTS]);
  }
}
