import { Module } from '@nestjs/common';
import { AppConfig } from '../../core/config/app-config.service';
import { QueuesModule } from '../../core/queues/queues.module';
import { CouriersModule } from '../couriers/couriers.module';
import { FulfillmentCoreModule } from '../fulfillment/fulfillment-core.module';
import { SettingsModule } from '../settings/settings.module';
import { ShipmentsModule } from '../shipments/shipments.module';
import { StorageModule } from '../storage/storage.module';
import { AdminOrderDocumentsController } from './controllers/admin-order-documents.controller';
import { DocumentsProcessor } from './processors/documents.processor';
import { ChromiumPdfRenderer } from './renderers/chromium-pdf.renderer';
import { MockPdfRenderer } from './renderers/mock-pdf.renderer';
import { PDF_RENDERER, type PdfRenderer } from './renderers/pdf-renderer.interface';
import { DocumentAccessService } from './services/document-access.service';
import { DocumentJobs } from './services/document-jobs.service';
import { OrderDocumentsService } from './services/order-documents.service';

/** What the papers say, and how they are printed (api and worker). */
@Module({
  imports: [CouriersModule, SettingsModule, ShipmentsModule, StorageModule],
  providers: [
    {
      provide: PDF_RENDERER,
      inject: [AppConfig],
      useFactory: (config: AppConfig): PdfRenderer =>
        config.get('PDF_RENDERER') === 'mock'
          ? new MockPdfRenderer()
          : new ChromiumPdfRenderer(config),
    },
    OrderDocumentsService,
  ],
  exports: [OrderDocumentsService, PDF_RENDERER],
})
export class DocumentsModule {}

/** `/admin/orders/:id/documents` (api only). */
@Module({
  imports: [DocumentsModule, FulfillmentCoreModule, QueuesModule, StorageModule],
  controllers: [AdminOrderDocumentsController],
  providers: [DocumentAccessService, DocumentJobs],
})
export class DocumentsAdminModule {}

/** Prints with Chromium (worker only). */
@Module({ imports: [DocumentsModule, QueuesModule], providers: [DocumentsProcessor] })
export class DocumentsWorkerModule {}
