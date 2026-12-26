import { Module } from '@nestjs/common';
import { SentryModule } from '@sentry/nestjs/setup';
import { CoreModule } from './core/core.module';
import { ThrottlingModule } from './core/throttling/throttling.module';
import { AuditViewerModule } from './modules/audit/audit-viewer.module';
import { AuthModule } from './modules/auth/auth.module';
import { CartModule } from './modules/cart/cart.module';
import { CatalogAdminModule } from './modules/catalog/catalog-admin.module';
import { CheckoutModule } from './modules/checkout/checkout.module';
import { CodAdminModule } from './modules/cod/cod.module';
import { CouponsAdminModule } from './modules/coupons/coupons.module';
import { CouriersAdminModule } from './modules/couriers/couriers.module';
import { AccountModule } from './modules/customers/customers.module';
import { DocumentsAdminModule } from './modules/documents/documents.module';
import { FulfillmentAdminModule } from './modules/fulfillment/fulfillment.module';
import { GeographyHttpModule } from './modules/geography/geography.module';
import { HealthModule } from './modules/health/health.module';
import { InventoryAdminModule } from './modules/inventory/inventory.module';
import { MediaAdminModule } from './modules/media/media.module';
import { MessagingHttpModule } from './modules/messaging/messaging.module';
import { OrdersAdminModule, OrdersHttpModule } from './modules/orders/orders.module';
import { PaymentsHttpModule } from './modules/payments/payments.module';
import { SettingsHttpModule } from './modules/settings/settings-http.module';
import { ShipmentsAdminModule } from './modules/shipments/shipments-admin.module';
import { ShippingAdminModule } from './modules/shipping/shipping.module';
import { StaffAdminModule } from './modules/staff/staff-admin.module';
import { StorefrontModule } from './modules/storefront/storefront.module';

/** Root module of the HTTP process. Domain modules are added phase by phase. */
@Module({
  imports: [
    SentryModule.forRoot(),
    CoreModule.forRoot('api'),
    ThrottlingModule,
    HealthModule,
    SettingsHttpModule,
    AuthModule,
    AccountModule,
    GeographyHttpModule,
    MessagingHttpModule,
    StaffAdminModule,
    AuditViewerModule,
    CatalogAdminModule,
    MediaAdminModule,
    InventoryAdminModule,
    StorefrontModule,
    ShippingAdminModule,
    CouponsAdminModule,
    CartModule,
    CheckoutModule,
    OrdersHttpModule,
    OrdersAdminModule,
    PaymentsHttpModule,
    CodAdminModule,
    CouriersAdminModule,
    ShipmentsAdminModule,
    FulfillmentAdminModule,
    DocumentsAdminModule,
  ],
})
export class AppModule {}
