import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { BullBoardModule } from '@bull-board/nestjs';
import { type DynamicModule, Module } from '@nestjs/common';
import { SentryModule } from '@sentry/nestjs/setup';
import { CoreModule } from './core/core.module';
import { CouriersWorkerModule } from './modules/couriers/couriers.module';
import { ALL_QUEUES } from './core/queues/queue-names';
import { DocumentsWorkerModule } from './modules/documents/documents.module';
import { EmailWorkerModule } from './modules/email/email.module';
import { HealthModule } from './modules/health/health.module';
import { MaintenanceModule } from './modules/maintenance/maintenance.module';
import { MediaWorkerModule } from './modules/media/media.module';
import { MessagingWorkerModule } from './modules/messaging/messaging.module';
import { OrdersWorkerModule } from './modules/orders/orders.module';
import { CatalogCacheModule } from './modules/storefront/catalog-cache.module';
import { ShipmentsWorkerModule } from './modules/shipments/shipments.module';
import { WebCacheWorkerModule } from './modules/web-cache/web-cache.module';

/** Queue dashboard, development only (it has no authentication). */
function bullBoard(): DynamicModule[] {
  if (process.env.NODE_ENV !== 'development') return [];
  return [
    BullBoardModule.forRoot({ route: '/queues', adapter: ExpressAdapter }),
    ...ALL_QUEUES.map((name) => BullBoardModule.forFeature({ name, adapter: BullMQAdapter })),
  ];
}

/**
 * Root module of the worker process: BullMQ processors and repeatable jobs, plus a
 * small HTTP server for health checks (and Bull Board in development).
 */
@Module({
  imports: [
    SentryModule.forRoot(),
    CoreModule.forRoot('worker'),
    HealthModule,
    MaintenanceModule,
    EmailWorkerModule,
    MessagingWorkerModule,
    MediaWorkerModule,
    CatalogCacheModule,
    WebCacheWorkerModule,
    OrdersWorkerModule,
    CouriersWorkerModule,
    ShipmentsWorkerModule,
    DocumentsWorkerModule,
    ...bullBoard(),
  ],
})
export class WorkerModule {}
