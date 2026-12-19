import { Module } from '@nestjs/common';

/**
 * Root module of the HTTP process. Core infrastructure (config, database, logging,
 * Swagger, health) arrives in Phase 1; domain modules after that.
 */
@Module({})
export class AppModule {}
