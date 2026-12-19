import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { DomainError } from '../../core/http/domain-error';
import { REDIS } from '../../core/redis/redis.module';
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

@Injectable()
export class HealthService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Database and Redis must answer. Storage and queue backlog checks join in later phases. */
  async readiness(): Promise<ReadinessDto> {
    const [database, redis] = await Promise.all([
      within(this.dataSource.query('SELECT 1')).then(
        () => 'up' as const,
        () => 'down' as const,
      ),
      within(this.redis.ping()).then(
        () => 'up' as const,
        () => 'down' as const,
      ),
    ]);
    if (database === 'down' || redis === 'down') {
      throw new DomainError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'Not ready',
        HttpStatus.SERVICE_UNAVAILABLE,
        [
          { field: 'database', message: database },
          { field: 'redis', message: redis },
        ],
      );
    }
    return { status: 'ok', checks: { database, redis } };
  }
}
