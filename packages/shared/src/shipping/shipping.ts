/** Shipping zones and cities (docs/02-data-model.md §7). Money values are paisa. */
export const ShippingLimits = {
  ZONE_NAME_MAX: 80,
  /** Rs 100,000. */
  FEE_MAX: 10_000_000,
  /** Rs 100 million. */
  FREE_THRESHOLD_MAX: 10_000_000_000,
  CITY_NAME_MAX: 80,
  CITY_ALIASES_MAX: 20,
  /** Cities put into a zone with one request. */
  ZONE_CITIES_MAX: 1000,
} as const;
