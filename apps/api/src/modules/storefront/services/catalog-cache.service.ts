import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { REDIS } from '../../../core/redis/redis.module';

export const CATALOG_VERSION_KEY = 'catalog:version';

/**
 * What the storefront reads, in Redis. Every key contains the catalog's version, which
 * changes with the catalog, so one write makes all of it stale at once; old entries are
 * never read again and expire.
 */
@Injectable()
export class CatalogCacheService {
  private readonly logger = new Logger(CatalogCacheService.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /**
   * The cache at the current version. Open it once per request, before any query: whatever
   * the request then reads, even across a change, can only be stored under the old version.
   */
  async open(): Promise<CatalogSnapshot> {
    const version = await this.version().catch((err: unknown) => {
      this.logger.warn({ err }, 'Catalog cache not available');
      return null;
    });
    return new CatalogSnapshot(this.redis, version, this.logger);
  }

  /** Call after a catalog change is committed. */
  async invalidate(): Promise<void> {
    await this.redis.set(CATALOG_VERSION_KEY, randomUUID()).catch((err: unknown) => {
      this.logger.error({ err }, 'Catalog cache not invalidated; it is stale until it expires');
    });
  }

  private async version(): Promise<string> {
    const current = await this.redis.get(CATALOG_VERSION_KEY);
    if (current !== null) return current;
    // Random, not a counter: starting again at 1 could bring old entries back to life.
    await this.redis.set(CATALOG_VERSION_KEY, randomUUID(), 'NX');
    return (await this.redis.get(CATALOG_VERSION_KEY))!;
  }
}

/** Redis being down only costs queries. */
export class CatalogSnapshot {
  constructor(
    private readonly redis: Redis,
    private readonly version: string | null,
    private readonly logger: Logger,
  ) {}

  /** The cached value, or `load()`'s, which must survive JSON. */
  async getOrLoad<T>(name: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
    if (this.version === null) return load();
    const key = `catalog:${this.version}:${name}`;
    const cached = await this.redis.get(key).catch((err: unknown) => {
      this.logger.warn({ err }, 'Catalog cache read failed');
      return null;
    });
    if (cached !== null) return JSON.parse(cached) as T;
    const value = await load();
    await this.redis
      .set(key, JSON.stringify(value), 'EX', ttlSeconds)
      .catch((err: unknown) => this.logger.warn({ err }, 'Catalog cache write failed'));
    return value;
  }
}
