import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QueuesModule } from '../../core/queues/queues.module';
import { CouriersModule } from '../couriers/couriers.module';
import { FulfillmentCoreModule } from '../fulfillment/fulfillment-core.module';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { OrderStatusModule } from '../orders/order-status.module';
import { StorageModule } from '../storage/storage.module';
import { ShipmentPackage } from './entities/shipment-package.entity';
import { Shipment } from './entities/shipment.entity';
import { CourierBookingProcessor } from './processors/courier-booking.processor';
import { BookingChangesService } from './services/booking-changes.service';
import { CourierBookingService } from './services/courier-booking.service';
import { ShipmentJobs } from './services/shipment-jobs.service';
import { ShipmentsService } from './services/shipments.service';

/** Courier bookings of orders (api and worker). Lower-level than orders, which change them. */
@Module({
  imports: [
    // Order and OrderItem too: shipments refer to them.
    TypeOrmModule.forFeature([Shipment, ShipmentPackage, Order, OrderItem]),
    QueuesModule,
    CouriersModule,
    FulfillmentCoreModule,
    OrderStatusModule,
    StorageModule,
  ],
  providers: [BookingChangesService, CourierBookingService, ShipmentJobs, ShipmentsService],
  exports: [BookingChangesService, CourierBookingService, ShipmentJobs, ShipmentsService],
})
export class ShipmentsModule {}

/** Books and fetches labels (worker only). */
@Module({ imports: [ShipmentsModule, QueuesModule], providers: [CourierBookingProcessor] })
export class ShipmentsWorkerModule {}
