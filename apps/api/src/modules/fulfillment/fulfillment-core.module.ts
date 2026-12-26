import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InventoryModule } from '../inventory/inventory.module';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { OrderStatusModule } from '../orders/order-status.module';
import { FulfillmentIssue } from './entities/fulfillment-issue.entity';
import { FulfillmentTaskItem } from './entities/fulfillment-task-item.entity';
import { FulfillmentTask } from './entities/fulfillment-task.entity';
import { FulfillmentFlowService } from './services/fulfillment-flow.service';
import { FulfillmentIssuesService } from './services/fulfillment-issues.service';

/** The tasks of an order: lower-level than orders, which open and end them. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      FulfillmentTask,
      FulfillmentTaskItem,
      FulfillmentIssue,
      // The tasks refer to them.
      Order,
      OrderItem,
    ]),
    InventoryModule,
    OrderStatusModule,
  ],
  providers: [FulfillmentFlowService, FulfillmentIssuesService],
  exports: [FulfillmentFlowService, FulfillmentIssuesService],
})
export class FulfillmentCoreModule {}
