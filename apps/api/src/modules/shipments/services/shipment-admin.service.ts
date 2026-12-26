import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ActorType,
  CourierAction,
  ErrorCode,
  OrderStatus,
  PaymentMethod,
  ShipmentStatus,
} from '@storeapp/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { CouriersService } from '../../couriers/services/couriers.service';
import { FulfillmentFlowService } from '../../fulfillment/services/fulfillment-flow.service';
import { Order } from '../../orders/entities/order.entity';
import { OrderStatusService } from '../../orders/services/order-status.service';
import { Shipment } from '../entities/shipment.entity';
import { BookingChangesService } from './booking-changes.service';
import { ShipmentsService } from './shipments.service';

export interface CancelShipmentInput {
  note: string;
  /** Books with another courier from now on. */
  courierId?: string;
}

/** What ADMIN does with bookings: retry a failed one, cancel one, change the courier. */
@Injectable()
export class ShipmentAdminService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly status: OrderStatusService,
    private readonly shipments: ShipmentsService,
    private readonly changes: BookingChangesService,
    private readonly couriers: CouriersService,
    private readonly flow: FulfillmentFlowService,
  ) {}

  /** The same parcels, with the address and amount of today, and maybe another courier. */
  async retry(id: string, courierId: string | undefined, staff: AuthenticatedStaff): Promise<void> {
    const actor: Actor = { type: ActorType.STAFF, id: staff.id };
    const seen = await this.find(id);
    await this.tx.run(async (tx) => {
      const { manager } = tx;
      const order = await this.status.lock(manager, seen.orderId);
      const shipment = await this.shipments.current(manager, order.id, true);
      if (shipment?.id !== id || shipment.status !== ShipmentStatus.BOOKING_FAILED) {
        throw DomainError.conflict(
          ErrorCode.INVALID_STATUS_TRANSITION,
          'Only a booking that failed can be tried again',
        );
      }
      await this.useCourier(manager, order, courierId ?? order.selectedCourierId!);
      await this.shipments.retry(tx, order, shipment, actor);
    });
  }

  /**
   * Cancels the booking, at the courier first. The order stays packed: it waits for its packer
   * to book it again. Cancelling the order itself is another action.
   */
  async cancel(id: string, input: CancelShipmentInput, staff: AuthenticatedStaff): Promise<void> {
    const actor: Actor = { type: ActorType.STAFF, id: staff.id };
    const { manager } = this.dataSource;
    const seen = await this.find(id);
    const order = await manager.findOneByOrFail(Order, { id: seen.orderId });
    const booked = await this.changes.live(manager, order.id);
    const failed = seen.status === ShipmentStatus.BOOKING_FAILED;
    if (booked?.id !== id && !failed) throw notCancellable(seen);
    // Before the courier is asked: a wrong courier should not cost the booking.
    if (input.courierId) await this.assertServes(manager, order, input.courierId);
    await this.changes.withCourier(
      order,
      booked,
      { action: CourierAction.CANCEL },
      actor,
      (agreed) =>
        this.tx.run(async (tx) => {
          const locked = await this.status.lock(tx.manager, order.id);
          const current = await this.shipments.current(tx.manager, order.id, true);
          if (current?.id !== id || current.status !== seen.status) throw notCancellable(seen);
          if (input.courierId) await this.useCourier(tx.manager, locked, input.courierId);
          await this.changes.record(tx, locked, agreed, actor, input.note, true);
          if (locked.status === OrderStatus.READY_FOR_COURIER) {
            await this.flow.reopenPacking(tx, locked, actor, { note: input.note });
          }
        }),
    );
  }

  private async find(id: string): Promise<Shipment> {
    const shipment = await this.dataSource.manager.findOneBy(Shipment, { id });
    if (!shipment) throw DomainError.notFound('Shipment not found');
    return shipment;
  }

  private async useCourier(manager: EntityManager, order: Order, courierId: string): Promise<void> {
    await this.assertServes(manager, order, courierId);
    if (order.selectedCourierId === courierId) return;
    // save(), not update(): the audit log only sees entity-manager saves.
    await manager.save(Object.assign(order, { selectedCourierId: courierId }));
  }

  private async assertServes(
    manager: EntityManager,
    order: Order,
    courierId: string,
  ): Promise<void> {
    const cod = order.paymentMethod === PaymentMethod.COD;
    await this.couriers.assertServiceable(courierId, order.shipCityId, cod, manager);
  }
}

function notCancellable(shipment: Shipment): DomainError {
  return DomainError.conflict(
    ErrorCode.INVALID_STATUS_TRANSITION,
    `Cannot cancel a shipment in status ${shipment.status}`,
  );
}
