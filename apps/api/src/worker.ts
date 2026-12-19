import './core/sentry/instrument';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppConfig } from './core/config/app-config.service';
import { WorkerModule } from './worker.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(WorkerModule, { bufferLogs: true });
  const config = app.get(AppConfig);
  app.useLogger(app.get(Logger));
  app.disable('x-powered-by');
  // Bull Board's UI needs inline scripts; the worker port is internal only.
  app.use(helmet({ contentSecurityPolicy: false }));
  app.enableShutdownHooks();
  const port = config.get('WORKER_PORT');
  await app.listen(port);
  const board =
    config.get('NODE_ENV') === 'development' ? `; queues at http://localhost:${port}/queues` : '';
  app.get(Logger).log(`Worker running; health on port ${port}${board}`, 'Bootstrap');
}

void bootstrap();
