import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { DomainError } from '../../core/http/domain-error';
import { REDIS } from '../../core/redis/redis.module';
import { STORAGE_SERVICE, type StorageService } from '../storage/storage-service.interface';
import { type ReadinessDto } from './health.dto';

const CHECK_TIMEOUT_MS = 2_000;

async function within<T>(promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

const upOrDown = (check: Promise<unknown>) =>
  within(check).then(
    () => 'up' as const,
    () => 'down' as const,
  );

@Injectable()
export class HealthService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  /**
   * Database, Redis and storage must answer; storage without credentials doesn't count
   * as down. Queue backlog checks join in a later phase.
   */
  async readiness(): Promise<ReadinessDto> {
    const [database, redis, storage] = await Promise.all([
      upOrDown(this.dataSource.query('SELECT 1')),
      upOrDown(this.redis.ping()),
      this.storage.configured ? upOrDown(this.storage.check()) : ('not_configured' as const),
    ]);
    const checks = { database, redis, storage };
    if (Object.values(checks).includes('down')) {
      throw new DomainError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'Not ready',
        HttpStatus.SERVICE_UNAVAILABLE,
        Object.entries(checks).map(([field, message]) => ({ field, message })),
      );
    }
    return { status: 'ok', checks };
  }
}
