import { Module } from '@nestjs/common';
import { CouriersModule } from '../couriers/couriers.module';
import { FulfillmentCoreModule } from '../fulfillment/fulfillment-core.module';
import { OrderStatusModule } from '../orders/order-status.module';
import { StorageModule } from '../storage/storage.module';
import { AdminShipmentsController } from './controllers/admin-shipments.controller';
import { TestShipmentsController } from './controllers/test-shipments.controller';
import { ShipmentAdminService } from './services/shipment-admin.service';
import { ShipmentQueryService } from './services/shipment-query.service';
import { ShipmentsModule } from './shipments.module';

/** `/admin/shipments` (api only). */
@Module({
  imports: [
    ShipmentsModule,
    CouriersModule,
    FulfillmentCoreModule,
    OrderStatusModule,
    StorageModule,
  ],
  controllers: [
    AdminShipmentsController,
    ...(process.env.NODE_ENV === 'test' ? [TestShipmentsController] : []),
  ],
  providers: [ShipmentAdminService, ShipmentQueryService],
  exports: [ShipmentQueryService],
})
export class ShipmentsAdminModule {}
