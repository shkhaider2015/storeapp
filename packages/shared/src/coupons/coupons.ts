/** Coupon rules shared by the API and the admin form (docs/11-workflows.md §12). */

export const CouponType = {
  /** `value` is basis points: 1000 = 10 %. */
  PERCENTAGE: 'PERCENTAGE',
  /** `value` is paisa off the items the coupon covers. */
  FIXED: 'FIXED',
  /** `value` is 0. */
  FREE_SHIPPING: 'FREE_SHIPPING',
} as const;
export type CouponType = (typeof CouponType)[keyof typeof CouponType];

export const CouponScope = {
  ALL: 'ALL',
  /** Products listed in these categories or below them. */
  CATEGORIES: 'CATEGORIES',
  PRODUCTS: 'PRODUCTS',
} as const;
export type CouponScope = (typeof CouponScope)[keyof typeof CouponScope];

export const CouponPaymentRestriction = {
  ANY: 'ANY',
  ONLINE: 'ONLINE',
  COD: 'COD',
} as const;
export type CouponPaymentRestriction =
  (typeof CouponPaymentRestriction)[keyof typeof CouponPaymentRestriction];

export const CouponRedemptionStatus = {
  ACTIVE: 'ACTIVE',
  /** The order was cancelled or came back before delivery: the use does not count. */
  REVERSED: 'REVERSED',
} as const;
export type CouponRedemptionStatus =
  (typeof CouponRedemptionStatus)[keyof typeof CouponRedemptionStatus];

/** Where a coupon stands today, for the admin list. */
export const CouponState = {
  ACTIVE: 'ACTIVE',
  SCHEDULED: 'SCHEDULED',
  EXPIRED: 'EXPIRED',
  USED_UP: 'USED_UP',
  DISABLED: 'DISABLED',
} as const;
export type CouponState = (typeof CouponState)[keyof typeof CouponState];

/** Money values are paisa. */
export const CouponLimits = {
  CODE_MAX: 30,
  DESCRIPTION_MAX: 300,
  /** 100 % in basis points. */
  PERCENTAGE_MAX: 10_000,
  /** Rs 100 million. */
  AMOUNT_MAX: 10_000_000_000,
  USAGE_LIMIT_MAX: 1_000_000,
  SCOPE_MAX: 200,
} as const;

/** Codes are stored and compared in upper case. */
export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

export interface CouponTerms {
  type: CouponType;
  value: number;
  maxDiscount: number | null;
  startsAt: Date | string | null;
  endsAt: Date | string | null;
  scope: CouponScope;
  categoryIds: readonly string[];
  productIds: readonly string[];
}

export type CouponTermsField = keyof CouponTerms;

/**
 * Fields of a coupon that contradict each other. Limits of a single field are checked by
 * the DTO and the form.
 */
export function couponTermsProblems(terms: CouponTerms): CouponTermsField[] {
  const problems: CouponTermsField[] = [];
  const { type, value, maxDiscount, startsAt, endsAt, scope } = terms;
  const valid = {
    PERCENTAGE: value > 0 && value <= CouponLimits.PERCENTAGE_MAX,
    FIXED: value > 0 && value <= CouponLimits.AMOUNT_MAX,
    FREE_SHIPPING: value === 0,
  }[type];
  if (!valid) problems.push('value');
  if (maxDiscount !== null && type !== CouponType.PERCENTAGE) problems.push('maxDiscount');
  if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) problems.push('endsAt');
  if ((scope === CouponScope.CATEGORIES) !== terms.categoryIds.length > 0) {
    problems.push('categoryIds');
  }
  if ((scope === CouponScope.PRODUCTS) !== terms.productIds.length > 0) problems.push('productIds');
  return problems;
}

export function couponState(
  coupon: {
    isActive: boolean;
    startsAt: Date | null;
    endsAt: Date | null;
    usageLimitTotal: number | null;
    timesUsed: number;
  },
  now: Date,
): CouponState {
  if (!coupon.isActive) return CouponState.DISABLED;
  if (coupon.endsAt && coupon.endsAt <= now) return CouponState.EXPIRED;
  if (coupon.usageLimitTotal !== null && coupon.timesUsed >= coupon.usageLimitTotal) {
    return CouponState.USED_UP;
  }
  if (coupon.startsAt && coupon.startsAt > now) return CouponState.SCHEDULED;
  return CouponState.ACTIVE;
}
