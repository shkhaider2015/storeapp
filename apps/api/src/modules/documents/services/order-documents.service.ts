import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ErrorCode, type Locale, type OrderDocument, OrderStatus } from '@storeapp/shared';
import { DataSource, MoreThan } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { Courier } from '../../couriers/entities/courier.entity';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { Order } from '../../orders/entities/order.entity';
import { SettingsService } from '../../settings/settings.service';
import { ShipmentsService } from '../../shipments/services/shipments.service';
import { STORAGE_SERVICE, type StorageService } from '../../storage/storage-service.interface';
import { PDF_RENDERER, type PdfRenderer } from '../renderers/pdf-renderer.interface';
import { documentPage } from '../templates/document-page';
import { orderDocumentHtml } from '../templates/order-documents';

export interface DocumentRequest {
  orderId: string;
  document: OrderDocument;
  locale: Locale;
}

export interface PreparedDocument {
  orderNumber: string;
  html: string;
  /** Where its PDF is, or will be: named after the content, so a changed order gets a new one. */
  key: string;
}

/** Nothing is agreed before the confirmation, and nothing is sold after a cancellation. */
const NO_PAPERS: readonly OrderStatus[] = [
  OrderStatus.PENDING_PAYMENT,
  OrderStatus.PENDING_CONFIRMATION,
  OrderStatus.CANCELLED,
];

/** Invoices and packing slips of an order, from what the order says now (api and worker). */
@Injectable()
export class OrderDocumentsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    @Inject(PDF_RENDERER) private readonly renderer: PdfRenderer,
    private readonly settings: SettingsService,
    private readonly shipments: ShipmentsService,
  ) {}

  async prepare({ orderId, document, locale }: DocumentRequest): Promise<PreparedDocument> {
    const { manager } = this.dataSource;
    const order = await manager.findOneBy(Order, { id: orderId });
    if (!order) throw DomainError.notFound('Order not found');
    if (NO_PAPERS.includes(order.status)) {
      throw DomainError.conflict(
        ErrorCode.DOCUMENT_NOT_AVAILABLE,
        'This order has no documents in its status',
      );
    }
    const [store, items, shipment] = await Promise.all([
      this.settings.get(),
      manager.find(OrderItem, {
        where: { orderId, quantity: MoreThan(0) },
        order: { position: 'ASC' },
      }),
      this.booked(orderId),
    ]);
    const body = orderDocumentHtml(document, { store, order, items, shipment }, locale);
    const html = await documentPage(body, locale);
    const hash = createHash('sha256').update(html).digest('hex').slice(0, 32);
    return {
      orderNumber: order.orderNumber,
      html,
      key: `documents/orders/${orderId}/${document}-${locale}-${hash}.pdf`,
    };
  }

  /** The PDF when it was made before. */
  async stored(key: string): Promise<Buffer | null> {
    const folder = key.slice(0, key.lastIndexOf('/') + 1);
    const keys = await this.storage.list('private', folder);
    return keys.includes(key) ? this.storage.get('private', key) : null;
  }

  /** Makes the PDF and keeps it. Again for the same content: nothing to do. */
  async render(request: DocumentRequest): Promise<{ key: string }> {
    const { key, html } = await this.prepare(request);
    if (!(await this.stored(key))) {
      const body = await this.renderer.render(html);
      await this.storage.put('private', { key, body, contentType: 'application/pdf' });
    }
    return { key };
  }

  private async booked(orderId: string) {
    const { manager } = this.dataSource;
    const shipment = await this.shipments.current(manager, orderId);
    if (!shipment?.trackingNumber) return null;
    const courier = await manager.findOneByOrFail(Courier, { id: shipment.courierId });
    const parcels = await this.shipments.packagesOf(manager, shipment.id);
    return {
      courierName: courier.name,
      trackingNumber: shipment.trackingNumber,
      parcels: parcels.length,
    };
  }
}
