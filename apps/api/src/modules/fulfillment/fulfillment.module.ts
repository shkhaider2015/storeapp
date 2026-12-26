import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MediaModule } from '../media/media.module';
import { OrderStatusModule } from '../orders/order-status.module';
import { OrdersModule } from '../orders/orders.module';
import { ShipmentsAdminModule } from '../shipments/shipments-admin.module';
import { ShipmentsModule } from '../shipments/shipments.module';
import { AdminFulfillmentController } from './controllers/admin-fulfillment.controller';
import { AdminOrderFulfillmentController } from './controllers/admin-order-fulfillment.controller';
import { FulfillmentCoreModule } from './fulfillment-core.module';
import { FulfillmentQueryService } from './services/fulfillment-query.service';
import { FulfillmentWorkService } from './services/fulfillment-work.service';
import { IssueResolutionService } from './services/issue-resolution.service';

/** `/admin/fulfillment` and the warehouse's side of `/admin/orders/:id` (api only). */
@Module({
  imports: [
    CatalogModule,
    FulfillmentCoreModule,
    InventoryModule,
    MediaModule,
    OrdersModule,
    OrderStatusModule,
    ShipmentsModule,
    ShipmentsAdminModule,
  ],
  controllers: [AdminFulfillmentController, AdminOrderFulfillmentController],
  providers: [FulfillmentQueryService, FulfillmentWorkService, IssueResolutionService],
})
export class FulfillmentAdminModule {}
