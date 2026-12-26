import { Injectable } from '@nestjs/common';
import {
  amountToCollect,
  ErrorCode,
  maskPhone,
  maskText,
  ShipmentDirection,
  shipmentMachine,
  ShipmentStatus,
  StatusEntityType,
} from '@storeapp/shared';
import { type EntityManager, Not } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { type Actor, StateMachineService } from '../../../core/state-machine/state-machine.service';
import { StatusHistory } from '../../../core/state-machine/status-history.entity';
import { type Tx } from '../../../core/state-machine/transaction.service';
import { CourierCityCoverage } from '../../couriers/entities/courier-city-coverage.entity';
import {
  type BookingPackage,
  type BookingRequest,
} from '../../couriers/providers/courier-provider.interface';
import { type StatusReason } from '../../orders/services/order-status.service';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { type Order } from '../../orders/entities/order.entity';
import { ShipmentPackage } from '../entities/shipment-package.entity';
import { Shipment } from '../entities/shipment.entity';
import { BookingRequestedEvent } from '../events/shipment.events';

const S = ShipmentStatus;

/**
 * The shipments of an order (docs/03-state-machines.md §4). Writes run in the caller's
 * transaction, after the caller locked the order. Calls to the courier are not made here.
 */
@Injectable()
export class ShipmentsService {
  constructor(private readonly stateMachine: StateMachineService) {}

  /** The one on its way to the customer, whatever its state; cancelled ones are history. */
  async current(manager: EntityManager, orderId: string, lock = false): Promise<Shipment | null> {
    return manager.findOne(Shipment, {
      where: { orderId, direction: ShipmentDirection.FORWARD, status: Not(S.CANCELLED) },
      order: { createdAt: 'DESC', id: 'DESC' },
      ...(lock && { lock: { mode: 'pessimistic_write' as const } }),
    });
  }

  async packagesOf(manager: EntityManager, shipmentId: string): Promise<ShipmentPackage[]> {
    return manager.find(ShipmentPackage, { where: { shipmentId }, order: { packageNo: 'ASC' } });
  }

  /**
   * Asks for a booking with the order's courier: a new shipment, or the failed one with
   * corrected parcels.
   */
  async request(
    tx: Tx,
    order: Order,
    packages: readonly BookingPackage[],
    staffId: string,
    actor: Actor,
  ): Promise<Shipment> {
    const { manager } = tx;
    const existing = await this.current(manager, order.id, true);
    if (existing?.status === S.BOOKING_FAILED) {
      await manager.delete(ShipmentPackage, { shipmentId: existing.id });
      await this.savePackages(manager, existing.id, packages);
      Object.assign(existing, { bookedBy: staffId });
      await this.retry(tx, order, existing, actor);
      return existing;
    }
    if (existing) {
      throw existing.status === S.PENDING_BOOKING
        ? bookingInProgress()
        : DomainError.conflict(ErrorCode.BOOKING_EXISTS, 'This order is booked already');
    }
    const shipment = await manager.save(
      manager.create(Shipment, {
        orderId: order.id,
        courierId: courierOf(order),
        direction: ShipmentDirection.FORWARD,
        status: S.PENDING_BOOKING,
        ...amountsOf(order),
        bookedBy: staffId,
        bookingAttempts: 0,
        labelRevision: 1,
      }),
    );
    await this.savePackages(manager, shipment.id, packages);
    await manager.save(
      manager.create(StatusHistory, {
        entityType: StatusEntityType.SHIPMENT,
        entityId: shipment.id,
        orderId: order.id,
        field: 'status',
        fromStatus: null,
        toStatus: shipment.status,
        event: 'REQUEST_BOOKING',
        actorType: actor.type,
        actorId: actor.id ?? null,
        metadata: { packages: packages.length },
      }),
    );
    tx.publishAfterCommit(new BookingRequestedEvent(shipment.id, 0));
    return shipment;
  }

  /** The order may have changed since: courier and amounts are taken from it again. */
  async retry(tx: Tx, order: Order, shipment: Shipment, actor: Actor): Promise<void> {
    await this.move(tx, shipment, 'RETRY_BOOKING', actor);
    await tx.manager.save(
      Object.assign(shipment, {
        courierId: courierOf(order),
        ...amountsOf(order),
        lastBookingError: null,
      }),
    );
    tx.publishAfterCommit(new BookingRequestedEvent(shipment.id, shipment.bookingAttempts));
  }

  /** The courier was told already, or never had it. */
  async markCancelled(tx: Tx, shipment: Shipment, actor: Actor, reason: string): Promise<void> {
    await this.move(tx, shipment, 'CANCEL', actor, { note: reason });
    await tx.manager.save(
      Object.assign(shipment, { cancelledAt: new Date(), cancelReason: reason }),
    );
  }

  async move(
    tx: Tx,
    shipment: Shipment,
    event: string,
    actor: Actor,
    why?: StatusReason,
  ): Promise<void> {
    const { to } = await this.stateMachine.transition<ShipmentStatus>(tx, {
      machine: shipmentMachine,
      entityType: StatusEntityType.SHIPMENT,
      target: { table: 'shipments', id: shipment.id, versionColumn: null },
      from: shipment.status,
      event,
      actor,
      orderId: shipment.orderId,
      ...why,
    });
    shipment.status = to;
  }

  /** What the courier is told, from the order as it is now (or as an edit will make it). */
  async bookingRequest(
    manager: EntityManager,
    order: Order,
    shipment: Pick<Shipment, 'id' | 'courierId'>,
  ): Promise<BookingRequest> {
    const [packages, items, coverage] = [
      await this.packagesOf(manager, shipment.id),
      await manager.findBy(OrderItem, { orderId: order.id }),
      await manager.findOneBy(CourierCityCoverage, {
        courierId: shipment.courierId,
        cityId: order.shipCityId,
      }),
    ];
    return {
      reference: shipment.id,
      orderNumber: order.orderNumber,
      recipient: { name: order.shipFullName, phone: order.shipPhoneE164 },
      address: {
        line1: order.shipAddressLine1,
        line2: order.shipAddressLine2,
        area: order.shipArea,
        landmark: order.shipLandmark,
        postalCode: order.shipPostalCode,
        cityCode: coverage?.courierCityCode ?? null,
        cityName: coverage?.courierCityName ?? order.shipCityNameEn,
      },
      packages: packages.map(({ weightGrams, lengthCm, widthCm, heightCm }) => ({
        weightGrams,
        lengthCm,
        widthCm,
        heightCm,
      })),
      pieces: items.reduce((sum, item) => sum + item.quantity, 0),
      ...amountsOf(order),
    };
  }

  private async savePackages(
    manager: EntityManager,
    shipmentId: string,
    packages: readonly BookingPackage[],
  ): Promise<void> {
    await manager.insert(
      ShipmentPackage,
      packages.map(({ weightGrams, lengthCm, widthCm, heightCm }, i) => ({
        shipmentId,
        packageNo: i + 1,
        weightGrams,
        lengthCm,
        widthCm,
        heightCm,
      })),
    );
  }
}

/** `cod_amount` and `declared_value` of an order's parcel. */
export function amountsOf(order: Order): { codAmount: number; declaredValue: number } {
  return {
    codAmount: amountToCollect(order),
    declaredValue: order.subtotal - order.discountTotal,
  };
}

/** For `booking_request`: personal data masked (CLAUDE.md rule 16). */
export function maskedRequest(request: BookingRequest): Record<string, unknown> {
  const { recipient, address } = request;
  const mask = (text: string | null) => (text ? maskText(text) : text);
  return {
    ...request,
    recipient: { name: maskText(recipient.name), phone: maskPhone(recipient.phone) },
    address: {
      ...address,
      line1: maskText(address.line1),
      line2: mask(address.line2),
      area: mask(address.area),
      landmark: mask(address.landmark),
    },
  };
}

export function bookingInProgress(): DomainError {
  return DomainError.conflict(
    ErrorCode.BOOKING_IN_PROGRESS,
    'The courier is being asked right now: try again in a moment',
  );
}

function courierOf(order: Order): string {
  // Set when the order is confirmed, which comes before any fulfillment.
  if (!order.selectedCourierId) throw new Error(`Order ${order.id} has no courier`);
  return order.selectedCourierId;
}
