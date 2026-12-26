import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { FulfillmentStage, FulfillmentTaskStatus, Permission } from '@storeapp/shared';
import { DataSource, In } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import { FulfillmentTask } from '../../fulfillment/entities/fulfillment-task.entity';
import { STORAGE_SERVICE, type StorageService } from '../../storage/storage-service.interface';
import { PDF_RENDERER, type PdfRenderer } from '../renderers/pdf-renderer.interface';
import { DocumentJobs } from './document-jobs.service';
import { type DocumentRequest, OrderDocumentsService } from './order-documents.service';

export interface DocumentFile {
  body: Buffer;
  orderNumber: string;
}

/** Documents for staff to print (api only). */
@Injectable()
export class DocumentAccessService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    @Inject(PDF_RENDERER) private readonly renderer: PdfRenderer,
    private readonly documents: OrderDocumentsService,
    private readonly jobs: DocumentJobs,
  ) {}

  async get(request: DocumentRequest, staff: AuthenticatedStaff): Promise<DocumentFile> {
    await this.assertAllowed(request.orderId, staff);
    const { key, orderNumber } = await this.documents.prepare(request);
    const stored = await this.documents.stored(key);
    if (stored) return { body: stored, orderNumber };
    // Browsers run in the worker only; the mock needs none.
    const made =
      this.renderer.name === 'mock'
        ? await this.documents.render(request)
        : await this.jobs.render(request, key);
    return { body: await this.storage.get('private', made.key), orderNumber };
  }

  /** The papers show a name, an address and a phone: packers get those of their own orders. */
  private async assertAllowed(orderId: string, staff: AuthenticatedStaff): Promise<void> {
    if (staff.permissions.includes(Permission.ORDERS_VIEW)) return;
    const own = await this.dataSource.manager.existsBy(FulfillmentTask, {
      orderId,
      assignedTo: staff.id,
      stage: FulfillmentStage.PACK,
      status: In([FulfillmentTaskStatus.CLAIMED, FulfillmentTaskStatus.DONE]),
    });
    if (!own) throw DomainError.notFound('Order not found');
  }
}
