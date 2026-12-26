import { type CourierCapabilities, CourierCode } from '@storeapp/shared';
import { textPdf } from '../../../../core/pdf/text-pdf';
import { DEFAULT_CITIES } from '../../../../database/seeds/cities.seed';
import {
  type Booking,
  type BookingRef,
  type BookingRequest,
  type CourierCity,
  type CourierLabel,
  type CourierProvider,
  CourierRejectedError,
  NO_CAPABILITIES,
} from '../courier-provider.interface';

/**
 * A courier for development and tests: it serves the cities we seed, with cash on delivery,
 * and accepts every booking. Tests set `cities` to another list, `unreachable` to see a courier
 * that is down, and `rejects` to see one that says no.
 *
 * It remembers bookings only in its own process. A tracking number follows from our reference,
 * so the api and the worker agree, and booking twice gives the same one.
 */
export class MockCourierProvider implements CourierProvider {
  readonly code = CourierCode.MOCK;
  capabilities: CourierCapabilities = { ...NO_CAPABILITIES, bookingUpdate: true, reattempt: true };
  cities: CourierCity[] | null = null;
  unreachable = false;
  /** Why it refuses every booking, change and cancellation; null = it does not. */
  rejects: string | null = null;
  /** What it was asked to carry, by tracking number: the newest version. */
  readonly booked = new Map<string, BookingRequest>();
  readonly cancelled: string[] = [];

  constructor(readonly configured: boolean) {}

  listServiceableCities(): Promise<CourierCity[]> {
    if (this.unreachable) return Promise.reject(new Error('Mock courier is unreachable'));
    const seeded = Object.values(DEFAULT_CITIES)
      .flat()
      .map(([name], i) => ({ code: `MCK-${i + 1}`, name, codAvailable: true }));
    return Promise.resolve(this.cities ?? seeded);
  }

  bookShipment(request: BookingRequest): Promise<Booking> {
    return this.answer(() => {
      const trackingNumber = `MCK${request.reference.replace(/-/g, '').slice(-12).toUpperCase()}`;
      this.booked.set(trackingNumber, request);
      return {
        trackingNumber,
        courierReference: null,
        raw: { status: 'BOOKED', trackingNumber, codAmount: request.codAmount },
      };
    });
  }

  getLabel({ trackingNumber }: BookingRef): Promise<CourierLabel> {
    return this.answer(() => {
      const request = this.booked.get(trackingNumber);
      const lines = ['MOCK COURIER', trackingNumber, ''];
      if (request) {
        lines.push(
          request.orderNumber,
          request.recipient.name,
          request.address.line1,
          request.address.cityName,
          `Parcels: ${request.packages.length}`,
          `Collect: Rs ${request.codAmount / 100}`,
        );
      }
      return { body: textPdf(lines), contentType: 'application/pdf', format: 'PDF' };
    });
  }

  cancelShipment({ trackingNumber }: BookingRef): Promise<void> {
    return this.answer(() => {
      this.booked.delete(trackingNumber);
      this.cancelled.push(trackingNumber);
    });
  }

  updateBooking({ trackingNumber }: BookingRef, request: BookingRequest): Promise<void> {
    return this.answer(() => {
      this.booked.set(trackingNumber, request);
    });
  }

  private answer<T>(work: () => T): Promise<T> {
    if (this.unreachable) return Promise.reject(new Error('Mock courier is unreachable'));
    if (this.rejects) return Promise.reject(new CourierRejectedError(this.rejects));
    return Promise.resolve(work());
  }
}
