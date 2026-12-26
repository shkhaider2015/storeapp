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

/**
 * A courier's API (docs/07-integrations.md §2). Phase 12 needs its city list; booking,
 * labels and tracking come with the phases that use them. Implementations throw when the
 * courier cannot be reached or refuses the call.
 */
export interface CourierProvider {
  readonly code: CourierCode;
  /** False: credentials are missing, so the courier is not offered. */
  readonly configured: boolean;
  readonly capabilities: CourierCapabilities;
  listServiceableCities(): Promise<CourierCity[]>;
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
