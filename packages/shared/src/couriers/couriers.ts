/** Couriers and the cities they serve (docs/02-data-model.md §7, docs/11-workflows.md §4). */

/** `couriers.code`. Each has a `CourierProvider`; MOCK is for development and tests only. */
export const CourierCode = { MOCK: 'MOCK', POSTEX: 'POSTEX', TCS: 'TCS' } as const;
export type CourierCode = (typeof CourierCode)[keyof typeof CourierCode];

/** What a courier's API can do; screens and services ask this, never the courier's name. */
export interface CourierCapabilities {
  /** Change the phone, address or COD amount of a booking instead of booking again. */
  bookingUpdate: boolean;
  reattempt: boolean;
  reversePickup: boolean;
  codSettlementApi: boolean;
  webhooks: boolean;
  bulkTracking: boolean;
}

/** `courier_city_coverage.admin_override`: staff know better than the courier's list. */
export const CoverageOverride = { ALLOW: 'ALLOW', BLOCK: 'BLOCK' } as const;
export type CoverageOverride = (typeof CoverageOverride)[keyof typeof CoverageOverride];

/** Whether a courier can take an order to a city. */
export const Serviceability = {
  SERVED: 'SERVED',
  /** Staff blocked the courier for this city. */
  BLOCKED: 'BLOCKED',
  /** Not on the courier's list (or never synced). */
  NOT_SERVED: 'NOT_SERVED',
  /** Delivers there, but does not collect cash. */
  COD_NOT_AVAILABLE: 'COD_NOT_AVAILABLE',
  /** The courier is switched off or has no credentials. */
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type Serviceability = (typeof Serviceability)[keyof typeof Serviceability];

export interface CityCoverage {
  apiServiceable: boolean;
  apiCodAvailable: boolean;
  adminOverride: CoverageOverride | null;
}

/**
 * The override wins; ALLOW includes cash on delivery, since staff only allow a city when
 * they know the courier delivers there as usual. Without a coverage row the courier has never
 * listed the city.
 */
export function serviceability(
  coverage: CityCoverage | null,
  { cod, available = true }: { cod: boolean; available?: boolean },
): Serviceability {
  if (!available) return Serviceability.UNAVAILABLE;
  if (coverage?.adminOverride === CoverageOverride.BLOCK) return Serviceability.BLOCKED;
  if (coverage?.adminOverride === CoverageOverride.ALLOW) return Serviceability.SERVED;
  if (!coverage?.apiServiceable) return Serviceability.NOT_SERVED;
  return cod && !coverage.apiCodAvailable
    ? Serviceability.COD_NOT_AVAILABLE
    : Serviceability.SERVED;
}

export const CourierLimits = {
  OVERRIDE_REASON_MAX: 300,
} as const;
