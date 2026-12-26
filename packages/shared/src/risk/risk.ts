/** Cash-on-delivery risk (docs/11-workflows.md §3). */

/** `phone_risk_profiles.status`. */
export const PhoneRiskStatus = {
  NORMAL: 'NORMAL',
  /** Orders are placed, but staff must look at them first. */
  FLAGGED: 'FLAGGED',
  /** No cash on delivery; paying online still works. */
  BLOCKED: 'BLOCKED',
} as const;
export type PhoneRiskStatus = (typeof PhoneRiskStatus)[keyof typeof PhoneRiskStatus];

/** Why an order looks risky (`orders.risk_signals`). */
export const RiskSignal = {
  PHONE_FLAGGED: 'PHONE_FLAGGED',
  PHONE_BLOCKED: 'PHONE_BLOCKED',
  HIGH_REFUSAL_RATE: 'HIGH_REFUSAL_RATE',
  HIGH_VALUE_FIRST_ORDER: 'HIGH_VALUE_FIRST_ORDER',
  MANY_ORDERS_PHONE: 'MANY_ORDERS_PHONE',
  MANY_ORDERS_IP: 'MANY_ORDERS_IP',
  CHANGING_DETAILS: 'CHANGING_DETAILS',
  WEAK_ADDRESS: 'WEAK_ADDRESS',
  HIGH_REFUSAL_CITY: 'HIGH_REFUSAL_CITY',
  DISPOSABLE_EMAIL: 'DISPOSABLE_EMAIL',
  /** The phone was proved by a code, but nobody answered the confirmation call. */
  UNREACHABLE: 'UNREACHABLE',
} as const;
export type RiskSignal = (typeof RiskSignal)[keyof typeof RiskSignal];

export const RiskRules = {
  /** From this score on, a COD order needs a manual review. It is never refused for it. */
  REVIEW_SCORE: 50,
  REFUSAL_PERCENT: 30,
  REFUSAL_MIN_ORDERS: 2,
  /** Orders in 24 hours, this one included. */
  MANY_ORDERS: 3,
  MANY_ORDERS_HOURS: 24,
  /** Different names or addresses in 30 days, this one included. */
  CHANGING_DETAILS: 3,
  CHANGING_DETAILS_DAYS: 30,
  CITY_REFUSAL_PERCENT: 30,
  /** Finished COD orders before a city's refusals say anything. */
  CITY_MIN_ORDERS: 20,
  CITY_DAYS: 90,
  ADDRESS_MIN_LENGTH: 12,
  REASON_MAX: 300,
} as const;

/** What each signal adds to the score. */
export const RISK_WEIGHTS: Record<RiskSignal, number> = {
  // Set by staff: always enough for a review.
  PHONE_FLAGGED: 100,
  PHONE_BLOCKED: 100,
  HIGH_REFUSAL_RATE: 50,
  MANY_ORDERS_PHONE: 40,
  HIGH_VALUE_FIRST_ORDER: 30,
  CHANGING_DETAILS: 25,
  // Mobile networks put many customers behind one address, so this one is weak.
  MANY_ORDERS_IP: 20,
  WEAK_ADDRESS: 20,
  HIGH_REFUSAL_CITY: 20,
  DISPOSABLE_EMAIL: 20,
  // Set by staff after a call; with one more signal the order needs a review.
  UNREACHABLE: 30,
};

export function riskScore(signals: readonly RiskSignal[]): number {
  return signals.reduce((sum, signal) => sum + RISK_WEIGHTS[signal], 0);
}

/** Refused or returned undelivered, in percent of the COD orders that were sent out. */
export function refusalPercent(counts: {
  delivered: number;
  refused: number;
  returnedRto: number;
}): number {
  const failed = counts.refused + counts.returnedRto;
  const finished = counts.delivered + failed;
  return finished ? Math.floor((failed * 100) / finished) : 0;
}

/** Too short to find, or without any number of a house, street, block or plot. */
export function isWeakAddress(address: { addressLine1: string; addressLine2: string | null }) {
  const text = [address.addressLine1, address.addressLine2 ?? ''].join(' ').trim();
  // Urdu keyboards type ۱۲۳ or ١٢٣.
  return text.length < RiskRules.ADDRESS_MIN_LENGTH || !/\p{Nd}/u.test(text);
}

const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com',
  'dispostable.com',
  'fakeinbox.com',
  'getnada.com',
  'grr.la',
  'guerrillamail.com',
  'guerrillamail.net',
  'maildrop.cc',
  'mailinator.com',
  'mailnesia.com',
  'mintemail.com',
  'moakt.com',
  'mohmal.com',
  'sharklasers.com',
  'temp-mail.org',
  'tempail.com',
  'tempmail.com',
  'throwawaymail.com',
  'trashmail.com',
  'yopmail.com',
]);

export function isDisposableEmail(email: string): boolean {
  return DISPOSABLE_DOMAINS.has(email.slice(email.lastIndexOf('@') + 1).toLowerCase());
}
