import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QueuesModule } from '../../core/queues/queues.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CodModule } from '../cod/cod.module';
import { CouponsModule } from '../coupons/coupons.module';
import { CustomersModule } from '../customers/customers.module';
import { GeographyModule } from '../geography/geography.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MediaModule } from '../media/media.module';
import { MessagingModule } from '../messaging/messaging.module';
import { PaymentsModule } from '../payments/payments.module';
import { SettingsModule } from '../settings/settings.module';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { AccountOrdersController } from './controllers/account-orders.controller';
import { PaymentWebhookController } from './controllers/payment-webhook.controller';
import { StoreOrdersController } from './controllers/store-orders.controller';
import { StoreTrackingController } from './controllers/store-tracking.controller';
import { OrderDiscount } from './entities/order-discount.entity';
import { OrderItem } from './entities/order-item.entity';
import { OrderNumberCounter } from './entities/order-number-counter.entity';
import { Order } from './entities/order.entity';
import { OrderAccessCookie } from './order-access-cookie';
import { PaymentsProcessor } from './processors/payments.processor';
import { ReservationsProcessor } from './processors/reservations.processor';
import { CustomerOrdersService } from './services/customer-orders.service';
import { OrderCancellationService } from './services/order-cancellation.service';
import { OrderExpiryService } from './services/order-expiry.service';
import { OrderPaymentsService } from './services/order-payments.service';
import { OrderPlacementService } from './services/order-placement.service';
import { OrderQueryService } from './services/order-query.service';
import { OrderRiskService } from './services/order-risk.service';
import { OrderStatusService } from './services/order-status.service';
import { OrderTrackingService } from './services/order-tracking.service';
import { OrderListener } from './services/order.listener';
import { PaymentWebhooksService } from './services/payment-webhooks.service';
import { ReservationsService } from './services/reservations.service';

/**
 * Orders and what happens to them (api and worker). Uses the lower-level payments, cod,
 * coupons and inventory modules; none of them knows this one.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Order, OrderItem, OrderDiscount, OrderNumberCounter]),
    QueuesModule,
    // The entities an order points at.
    CatalogModule,
    CustomersModule,
    GeographyModule,
    MediaModule,
    CodModule,
    CouponsModule,
    InventoryModule,
    MessagingModule,
    PaymentsModule,
    SettingsModule,
    WebhooksModule,
  ],
  providers: [
    CustomerOrdersService,
    OrderCancellationService,
    OrderExpiryService,
    OrderListener,
    OrderPaymentsService,
    OrderPlacementService,
    OrderQueryService,
    OrderRiskService,
    OrderStatusService,
    OrderTrackingService,
    PaymentWebhooksService,
    ReservationsService,
    OrderAccessCookie,
  ],
  exports: [
    CustomerOrdersService,
    OrderAccessCookie,
    OrderExpiryService,
    OrderPaymentsService,
    OrderPlacementService,
    OrderQueryService,
    OrderTrackingService,
    PaymentWebhooksService,
    ReservationsService,
  ],
})
export class OrdersModule {}

/** `/store/orders`, `/store/track`, `/account/orders` and the gateway's webhook (api only). */
@Module({
  imports: [OrdersModule],
  controllers: [
    StoreOrdersController,
    AccountOrdersController,
    StoreTrackingController,
    PaymentWebhookController,
  ],
})
export class OrdersHttpModule {}

/** Expiry, unconfirmed orders and payment events (worker only). */
@Module({
  imports: [OrdersModule, QueuesModule],
  providers: [ReservationsProcessor, PaymentsProcessor],
})
export class OrdersWorkerModule {}
