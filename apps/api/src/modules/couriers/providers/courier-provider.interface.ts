import { type CourierCapabilities, type CourierCode } from '@storeapp/shared';

/** Every `CourierProvider` the app knows, one per courier code. */
export const COURIER_PROVIDERS = Symbol('COURIER_PROVIDERS');

/** A city on a courier's own list. */
export interface CourierCity {
  /** The courier's code for it, sent with bookings. */
  code: string;
  name: string;
  codAvailable: boolean;
}

export interface BookingPackage {
  weightGrams: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
}

/** What a courier needs to take one shipment. Our terms: each provider translates them. */
export interface BookingRequest {
  /**
   * Our id of the shipment, the same on every retry: a provider uses it so that a booking
   * whose answer got lost is not made twice.
   */
  reference: string;
  orderNumber: string;
  recipient: { name: string; phone: string };
  address: {
    line1: string;
    line2: string | null;
    area: string | null;
    landmark: string | null;
    postalCode: string | null;
    /** From the courier's own list (coverage sync), or our name of the city. */
    cityCode: string | null;
    cityName: string;
  };
  packages: BookingPackage[];
  /** Units in the parcels. */
  pieces: number;
  /** Paisa to collect at the door; 0 for a paid order. */
  codAmount: number;
  /** Paisa. */
  declaredValue: number;
}

export interface BookingRef {
  trackingNumber: string;
  courierReference: string | null;
}

export interface Booking extends BookingRef {
  /** The courier's answer, kept with the shipment (redacted). */
  raw: Record<string, unknown>;
}

export interface CourierLabel {
  body: Buffer;
  contentType: string;
  /** `PDF`, `ZPL`, … */
  format: string;
}

/** The courier understood and said no: trying the same again is pointless. Staff read the message. */
export class CourierRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CourierRejectedError';
  }
}

/**
 * A courier's API (docs/07-integrations.md §2); tracking and re-attempts come with the phases
 * that use them. Implementations throw `CourierRejectedError` when the courier refuses the
 * call, and any other error when it cannot be reached.
 */
export interface CourierProvider {
  readonly code: CourierCode;
  /** False: credentials are missing, so the courier is not offered. */
  readonly configured: boolean;
  readonly capabilities: CourierCapabilities;
  listServiceableCities(): Promise<CourierCity[]>;
  bookShipment(request: BookingRequest): Promise<Booking>;
  getLabel(booking: BookingRef): Promise<CourierLabel>;
  /** Before the parcel is handed over. */
  cancelShipment(booking: BookingRef): Promise<void>;
  /** Changes a booking to `request`. Only called when `capabilities.bookingUpdate`. */
  updateBooking(booking: BookingRef, request: BookingRequest): Promise<void>;
}

export type CourierProviders = ReadonlyMap<CourierCode, CourierProvider>;

export const NO_CAPABILITIES: CourierCapabilities = {
  bookingUpdate: false,
  reattempt: false,
  reversePickup: false,
  codSettlementApi: false,
  webhooks: false,
  bulkTracking: false,
};
