import { Module } from '@nestjs/common';
import { SentryModule } from '@sentry/nestjs/setup';
import { CoreModule } from './core/core.module';
import { ThrottlingModule } from './core/throttling/throttling.module';
import { HealthModule } from './modules/health/health.module';

/** Root module of the HTTP process. Domain modules are added phase by phase. */
@Module({
  imports: [SentryModule.forRoot(), CoreModule.forRoot('api'), ThrottlingModule, HealthModule],
})
export class AppModule {}
