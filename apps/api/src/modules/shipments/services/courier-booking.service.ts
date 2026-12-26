import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as Sentry from '@sentry/nestjs';
import {
  ActorType,
  ErrorCode,
  PaymentMethod,
  redact,
  scrubText,
  ShipmentStatus,
} from '@storeapp/shared';
import { DataSource, IsNull, LessThan } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import {
  type BookingRequest,
  type CourierProvider,
  CourierRejectedError,
} from '../../couriers/providers/courier-provider.interface';
import { CouriersService } from '../../couriers/services/couriers.service';
import { Order } from '../../orders/entities/order.entity';
import { STORAGE_SERVICE, type StorageService } from '../../storage/storage-service.interface';
import { Shipment } from '../entities/shipment.entity';
import { LabelNeededEvent } from '../events/shipment.events';
import { ShipmentJobs } from './shipment-jobs.service';
import { maskedRequest, ShipmentsService } from './shipments.service';

const JOB: Actor = { type: ActorType.JOB };
const ERROR_MAX = 500;
/** After this a job that should have run is asked for again. */
const STUCK_MINUTES = 5;

/**
 * Talks to the couriers about shipments, never inside a transaction: ask first, then write
 * what they answered, if the shipment still waits for it.
 */
@Injectable()
export class CourierBookingService {
  private readonly logger = new Logger(CourierBookingService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly shipments: ShipmentsService,
    private readonly couriers: CouriersService,
    private readonly jobs: ShipmentJobs,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  /**
   * Books a shipment. A refusal is final at once; a courier that cannot be reached is asked
   * again by the queue until `lastAttempt`. The order stays in PACKING either way.
   */
  async book(shipmentId: string, lastAttempt = true): Promise<ShipmentStatus | null> {
    const { manager } = this.dataSource;
    const shipment = await manager.findOneBy(Shipment, { id: shipmentId });
    if (shipment?.status !== ShipmentStatus.PENDING_BOOKING) return shipment?.status ?? null;
    await manager.increment(Shipment, { id: shipmentId }, 'bookingAttempts', 1);
    const order = await manager.findOneByOrFail(Order, { id: shipment.orderId });
    const request = await this.shipments.bookingRequest(manager, order, shipment);
    try {
      // An override may have closed the city since the order was confirmed.
      await this.couriers.assertServiceable(
        shipment.courierId,
        order.shipCityId,
        order.paymentMethod === PaymentMethod.COD,
      );
      const provider = await this.providerOf(shipment);
      const booking = await provider.bookShipment(request);
      return await this.finish(shipmentId, request, 'BOOKED', {
        trackingNumber: booking.trackingNumber,
        courierReference: booking.courierReference,
        bookingResponse: redact(booking.raw),
        bookedAt: new Date(),
        lastBookingError: null,
      });
    } catch (err) {
      const final =
        lastAttempt || err instanceof CourierRejectedError || err instanceof DomainError;
      if (!final) throw err;
      this.logger.warn({ err, shipmentId }, 'Courier booking failed');
      return this.finish(shipmentId, request, 'BOOKING_FAILED', { lastBookingError: words(err) });
    }
  }

  /** Fetches the label into the private bucket. An older revision is not kept. */
  async fetchLabel(shipmentId: string, revision: number): Promise<boolean> {
    const { manager } = this.dataSource;
    const shipment = await manager.findOneBy(Shipment, { id: shipmentId });
    if (!wantsLabel(shipment, revision)) return false;
    try {
      const provider = await this.providerOf(shipment);
      const label = await provider.getLabel(refOf(shipment));
      const key = `labels/${shipmentId}/${revision}.${label.format.toLowerCase()}`;
      await this.storage.put('private', { key, body: label.body, contentType: label.contentType });
      return await this.dataSource.transaction(async (locked) => {
        const current = await locked.findOne(Shipment, {
          where: { id: shipmentId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!wantsLabel(current, revision)) return false;
        await locked.save(
          Object.assign(current, {
            labelFileKey: key,
            labelFormat: label.format,
            lastLabelError: null,
          }),
        );
        return true;
      });
    } catch (err) {
      await manager.update(Shipment, { id: shipmentId }, { lastLabelError: words(err) });
      throw err;
    }
  }

  /** 409 when the courier refuses or cannot be reached: then nothing may change on our side. */
  async cancel(shipment: Shipment): Promise<void> {
    await this.ask(shipment, (provider) => provider.cancelShipment(refOf(shipment)));
  }

  async update(shipment: Shipment, request: BookingRequest): Promise<void> {
    await this.ask(shipment, (provider) => provider.updateBooking(refOf(shipment), request));
  }

  /** Jobs that got lost (Redis was down, a crash between commit and queue) are asked for again. */
  async sweep(): Promise<{ bookings: number; labels: number }> {
    const { manager } = this.dataSource;
    const before = new Date(Date.now() - STUCK_MINUTES * 60_000);
    const bookings = await manager.findBy(Shipment, {
      status: ShipmentStatus.PENDING_BOOKING,
      updatedAt: LessThan(before),
    });
    const labels = await manager.findBy(Shipment, {
      status: ShipmentStatus.BOOKED,
      labelFileKey: IsNull(),
      updatedAt: LessThan(before),
    });
    for (const { id, bookingAttempts } of bookings) {
      await this.jobs.book({ shipmentId: id, attempts: bookingAttempts });
    }
    for (const { id, labelRevision } of labels) {
      await this.jobs.label({ shipmentId: id, revision: labelRevision });
    }
    return { bookings: bookings.length, labels: labels.length };
  }

  private async finish(
    shipmentId: string,
    request: BookingRequest,
    event: 'BOOKED' | 'BOOKING_FAILED',
    values: Partial<Shipment>,
  ): Promise<ShipmentStatus> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      const shipment = await manager.findOneOrFail(Shipment, {
        where: { id: shipmentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (shipment.status !== ShipmentStatus.PENDING_BOOKING) return shipment.status;
      // The tracking number first: the CHECK wants it on a booked shipment.
      await manager.save(
        Object.assign(shipment, { bookingRequest: maskedRequest(request), ...values }),
      );
      const note = values.lastBookingError;
      await this.shipments.move(tx, shipment, event, JOB, { ...(note && { note }) });
      if (event === 'BOOKED') {
        tx.publishAfterCommit(new LabelNeededEvent(shipment.id, shipment.labelRevision));
      }
      return shipment.status;
    });
  }

  private async ask(
    shipment: Shipment,
    call: (provider: CourierProvider) => Promise<void>,
  ): Promise<void> {
    try {
      await call(await this.providerOf(shipment));
    } catch (err) {
      this.logger.warn({ err, shipmentId: shipment.id }, 'Courier request failed');
      const rejected = err instanceof CourierRejectedError;
      if (!rejected) Sentry.captureException(err);
      throw DomainError.conflict(
        ErrorCode.COURIER_REQUEST_FAILED,
        rejected ? 'The courier refused the change' : 'The courier could not be reached',
        [{ rejected, message: words(err) }],
      );
    }
  }

  private async providerOf(shipment: Pick<Shipment, 'courierId'>): Promise<CourierProvider> {
    const { courier } = await this.couriers.get(shipment.courierId);
    const provider = this.couriers.provider(courier.code);
    if (!provider) throw new Error(`No provider for courier ${courier.code}`);
    return provider;
  }
}

function refOf({ trackingNumber, courierReference }: Shipment) {
  if (!trackingNumber) throw new Error('The shipment is not booked');
  return { trackingNumber, courierReference };
}

function wantsLabel(shipment: Shipment | null, revision: number): shipment is Shipment {
  return (
    shipment?.status === ShipmentStatus.BOOKED &&
    shipment.labelRevision === revision &&
    shipment.labelFileKey === null
  );
}

/** What staff read about a failure. Only a courier's own words are repeated. */
function words(err: unknown): string {
  if (err instanceof CourierRejectedError || err instanceof DomainError) {
    return scrubText(err.message).slice(0, ERROR_MAX);
  }
  return 'The courier could not be reached';
}
