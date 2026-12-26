import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type Redis from 'ioredis';
import { AppConfig } from '../config/app-config.service';
import { REDIS } from '../redis/redis.module';
import type { Request } from 'express';
import { AUTH_RATE_LIMIT } from './auth-rate-limit.decorator';
import { isInternalRead } from './internal-request';
import { RedisThrottlerStorage } from './redis-throttler.storage';

/**
 * Default per-IP limit for every route, plus the stricter `auth` limit on routes marked
 * @AuthRateLimit() (sign-in, password reset, invites). Other strict limits (OTP,
 * tracking lookups) use @Throttle() on their routes.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [AppConfig, REDIS],
      useFactory: (config: AppConfig, redis: Redis) => ({
        throttlers: [
          {
            name: 'default',
            ttl: config.get('THROTTLE_TTL_SECONDS') * 1000,
            limit: config.get('THROTTLE_LIMIT'),
            skipIf: (context) =>
              isInternalRead(
                context.switchToHttp().getRequest<Request>(),
                config.get('INTERNAL_API_SECRET'),
              ),
          },
          {
            name: 'auth',
            ttl: config.get('AUTH_THROTTLE_TTL_SECONDS') * 1000,
            limit: config.get('AUTH_THROTTLE_LIMIT'),
            // Only routes marked @AuthRateLimit().
            skipIf: (context) => !Reflect.getMetadata(AUTH_RATE_LIMIT, context.getHandler()),
          },
        ],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class ThrottlingModule {}
