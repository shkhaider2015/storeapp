import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as Sentry from '@sentry/nestjs';
import { CourierAction, ErrorCode, OrderStatus, ShipmentStatus } from '@storeapp/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { CouriersService } from '../../couriers/services/couriers.service';
import { FulfillmentFlowService } from '../../fulfillment/services/fulfillment-flow.service';
import { Order } from '../../orders/entities/order.entity';
import { OrderStatusService } from '../../orders/services/order-status.service';
import { type Shipment } from '../entities/shipment.entity';
import { LabelNeededEvent } from '../events/shipment.events';
import { CourierBookingService } from './courier-booking.service';
import { amountsOf, bookingInProgress, ShipmentsService } from './shipments.service';

type Change = Exclude<CourierAction, 'NONE'>;

/** A change the courier has agreed to, for the transaction that records it. */
export interface AgreedChange {
  readonly action: Change;
  readonly shipment: Shipment;
}

interface ChangeRequest {
  action: CourierAction;
  /** UPDATE: the order as it will be. */
  changed?: Order;
  /** Cancels on our side although the courier refuses: staff settle it with them. */
  force?: boolean;
}

/**
 * Changes of an order that is booked with a courier (docs/11-workflows.md §6): the courier is
 * asked first, outside any transaction, and only what it agreed to is saved. When saving fails
 * after that, the shipment is brought back in line with what the courier now has.
 */
@Injectable()
export class BookingChangesService {
  private readonly logger = new Logger(BookingChangesService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly shipments: ShipmentsService,
    private readonly booking: CourierBookingService,
    private readonly couriers: CouriersService,
    private readonly flow: FulfillmentFlowService,
    private readonly status: OrderStatusService,
  ) {}

  /** The booking a change of the order has to deal with. 409 while the courier is being asked. */
  async live(manager: EntityManager, orderId: string): Promise<Shipment | null> {
    const shipment = await this.shipments.current(manager, orderId);
    if (shipment?.status === ShipmentStatus.PENDING_BOOKING) throw bookingInProgress();
    return shipment?.status === ShipmentStatus.BOOKED ? shipment : null;
  }

  /** UPDATE, unless this courier cannot change a booking: then it is made again. */
  async possible(action: CourierAction, shipment: Shipment): Promise<CourierAction> {
    if (action !== CourierAction.UPDATE) return action;
    const { capabilities } = await this.couriers.get(shipment.courierId);
    return capabilities.bookingUpdate ? CourierAction.UPDATE : CourierAction.REBOOK;
  }

  /** Asks the courier, then runs `save` (a transaction of its own) with what was agreed. */
  async withCourier<T>(
    order: Order,
    shipment: Shipment | null,
    request: ChangeRequest,
    actor: Actor,
    save: (agreed: AgreedChange | null) => Promise<T>,
  ): Promise<T> {
    if (!shipment || request.action === CourierAction.NONE) return save(null);
    const { manager } = this.dataSource;
    const { action } = request;
    if (action === CourierAction.UPDATE) {
      const changed = request.changed ?? order;
      await this.booking.update(
        shipment,
        await this.shipments.bookingRequest(manager, changed, shipment),
      );
    } else {
      await this.cancelBooking(shipment, request.force ?? false);
    }
    try {
      return await save({ action, shipment });
    } catch (err) {
      await this.reconcile(order, { action, shipment }, actor);
      throw err;
    }
  }

  /**
   * In the transaction of the change, after the order was locked: records what the courier
   * agreed to. A failed booking goes too when the items change. Without agreement a booking
   * that turned up meanwhile stops the change.
   */
  async record(
    tx: Tx,
    order: Order,
    agreed: AgreedChange | null,
    actor: Actor,
    reason: string,
    itemsGone: boolean,
  ): Promise<void> {
    const { manager } = tx;
    const shipment = await this.shipments.current(manager, order.id, true);
    if (!agreed) {
      if (shipment?.status === ShipmentStatus.BOOKING_FAILED && itemsGone) {
        await this.shipments.markCancelled(tx, shipment, actor, reason);
      } else if (itemsGone && shipment) {
        throw changedMeanwhile();
      }
      return;
    }
    if (!same(shipment, agreed.shipment)) throw changedMeanwhile();
    switch (agreed.action) {
      case CourierAction.CANCEL:
        await this.shipments.markCancelled(tx, shipment, actor, reason);
        return;
      case CourierAction.REBOOK: {
        const packages = await this.shipments.packagesOf(manager, shipment.id);
        await this.shipments.markCancelled(tx, shipment, actor, reason);
        await this.shipments.request(tx, order, packages, shipment.bookedBy, actor);
        await this.backToPacker(tx, order, actor, reason);
        return;
      }
      case CourierAction.UPDATE: {
        await manager.save(
          Object.assign(shipment, {
            ...amountsOf(order),
            labelRevision: shipment.labelRevision + 1,
            labelFileKey: null,
          }),
        );
        tx.publishAfterCommit(new LabelNeededEvent(shipment.id, shipment.labelRevision));
        await this.backToPacker(tx, order, actor, reason);
      }
    }
  }

  /** The parcel needs a new label before it can go. */
  private async backToPacker(tx: Tx, order: Order, actor: Actor, note: string): Promise<void> {
    if (order.status !== OrderStatus.READY_FOR_COURIER) return;
    await this.flow.reopenPacking(tx, order, actor, { note });
  }

  private async cancelBooking(shipment: Shipment, force: boolean): Promise<void> {
    try {
      await this.booking.cancel(shipment);
    } catch (err) {
      if (!force) throw err;
      this.logger.warn({ shipmentId: shipment.id }, 'Booking cancelled without the courier');
      Sentry.captureMessage('A booking was cancelled although the courier did not agree');
    }
  }

  /** The courier changed something, but the order did not: our side follows the courier. */
  private async reconcile(order: Order, agreed: AgreedChange, actor: Actor): Promise<void> {
    const { action, shipment } = agreed;
    try {
      if (action === CourierAction.UPDATE) {
        const { manager } = this.dataSource;
        // As it is now: whoever changed it meanwhile may have told the courier as well.
        const current = await manager.findOneByOrFail(Order, { id: order.id });
        await this.booking.update(
          shipment,
          await this.shipments.bookingRequest(manager, current, shipment),
        );
        return;
      }
      await this.tx.run(async (tx) => {
        const locked = await this.status.lock(tx.manager, order.id);
        const current = await this.shipments.current(tx.manager, order.id, true);
        if (!same(current, shipment)) return;
        const reason = 'Cancelled at the courier for a change that was not saved';
        await this.shipments.markCancelled(tx, current, actor, reason);
        await this.backToPacker(tx, locked, actor, reason);
      });
    } catch (err) {
      this.logger.error({ err, shipmentId: shipment.id }, 'A booking is out of step');
      Sentry.captureException(err);
    }
  }
}

function same(current: Shipment | null, agreed: Shipment): current is Shipment {
  return (
    current !== null &&
    current.id === agreed.id &&
    current.status === agreed.status &&
    current.labelRevision === agreed.labelRevision
  );
}

function changedMeanwhile(): DomainError {
  return DomainError.conflict(
    ErrorCode.VERSION_CONFLICT,
    'The booking was changed by someone else. Reload and try again.',
  );
}
