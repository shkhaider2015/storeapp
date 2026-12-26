import './core/sentry/instrument';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { AppConfig } from './core/config/app-config.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    // Payment webhooks are signed over the raw body.
    rawBody: true,
  });
  configureApp(app);
  const port = app.get(AppConfig).get('API_PORT');
  await app.listen(port);
  app.get(Logger).log(`API listening on port ${port}`, 'Bootstrap');
}

void bootstrap();
