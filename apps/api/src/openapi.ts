import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { AppModule } from './app.module';
import { API_PREFIX } from './configure-app';
import { createOpenApiDocument, SWAGGER_PATH } from './core/swagger/setup-swagger';

/**
 * Writes the OpenAPI document to packages/api-client/openapi.json (`pnpm openapi`).
 * Preview mode builds the module graph without instantiating providers, so no database,
 * Redis or other service is needed.
 */
async function main(): Promise<void> {
  const out = resolve(
    process.argv[2] ?? resolve(__dirname, '../../../packages/api-client/openapi.json'),
  );
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    preview: true,
    logger: false,
  });
  app.setGlobalPrefix(API_PREFIX, { exclude: [SWAGGER_PATH, `${SWAGGER_PATH}-json`] });
  const document = createOpenApiDocument(app);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(document, null, 2)}\n`);
  await app.close();
}

void main();
