import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/configure-app';
import { AppConfig } from '../../src/core/config/app-config.service';
import { type Env } from '../../src/core/config/env.schema';
import { E2eAdminUnguardedController, E2eTestController } from './e2e-test.controller';

@Module({
  imports: [AppModule],
  controllers: [E2eTestController, E2eAdminUnguardedController],
})
class E2eAppModule {}

/**
 * The real API (AppModule + configureApp) plus test-only routes. `config` overrides
 * individual validated settings for one app instance (e.g. a low auth rate limit).
 */
export async function createTestApp(config: Partial<Env> = {}): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({ imports: [E2eAppModule] });
  if (Object.keys(config).length) {
    builder = builder.overrideProvider(AppConfig).useFactory({
      inject: [ConfigService],
      factory: (configService: ConfigService<Env, true>) => {
        const real = new AppConfig(configService);
        return Object.assign(Object.create(AppConfig.prototype) as AppConfig, {
          get: <K extends keyof Env>(key: K): Env[K] =>
            key in config ? (config[key] as Env[K]) : real.get(key),
        });
      },
    });
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    bufferLogs: true,
    rawBody: true,
  });
  configureApp(app);
  await app.init();
  return app;
}
