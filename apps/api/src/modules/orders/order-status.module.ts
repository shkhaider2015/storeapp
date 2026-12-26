import { Module } from '@nestjs/common';
import { OrderStatusService } from './services/order-status.service';

/** Moving an order through its machines: for this module and the lower-level ones that need it. */
@Module({ providers: [OrderStatusService], exports: [OrderStatusService] })
export class OrderStatusModule {}
