import {
  allocate,
  CouponPaymentRestriction,
  type CouponProblem,
  CouponScope,
  CouponType,
  ErrorCode,
  PaymentMethod,
  percentageOf,
} from '@storeapp/shared';

/**
 * The totals of a cart or an order (docs/11-workflows.md §11): pure functions, so every rule
 * is tested on its own. All amounts are whole paisa.
 */

export interface PricingLine {
  variantId: string;
  productId: string;
  /** Categories that list the product, with the ones above them. */
  categoryIds: readonly string[];
  unitPrice: number;
  /** Set = the variant is on sale. */
  compareAtPrice: number | null;
  quantity: number;
}

export interface PricingCoupon {
  type: CouponType;
  /** Basis points, paisa or 0, by `type`. */
  value: number;
  maxDiscount: number | null;
  minOrderValue: number | null;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimitTotal: number | null;
  timesUsed: number;
  usageLimitPerCustomer: number | null;
  /** Uses by this customer that count. */
  usesByCustomer: number;
  scope: CouponScope;
  categoryIds: readonly string[];
  productIds: readonly string[];
  excludeSaleItems: boolean;
  paymentMethodRestriction: CouponPaymentRestriction;
  isActive: boolean;
}

export interface PricingInput {
  lines: readonly PricingLine[];
  coupon: PricingCoupon | null;
  /** Null while the city is not known: the total is then without delivery. */
  shipping: { fee: number; freeThreshold: number | null } | null;
  /** Null while it is not chosen: a coupon for one method still applies. */
  paymentMethod: PaymentMethod | null;
  /** Charged when the method is COD. */
  codFee: number;
  /** Off by staff after the coupon, spread over all items; never more than they cost. */
  manualDiscount?: number;
  now: Date;
}

export interface PricedLine {
  variantId: string;
  subtotal: number;
  /** Its share of the discount. */
  discount: number;
  total: number;
}

export interface PricingResult {
  lines: PricedLine[];
  subtotal: number;
  discountTotal: number;
  /** What the customer pays for delivery; null while the city is not known. */
  shippingFee: number | null;
  /** Taken off the fee by a FREE_SHIPPING coupon. */
  shippingDiscount: number;
  /** The part of `discountTotal` staff gave; the rest is the coupon's. */
  manualDiscount: number;
  codFee: number;
  /** Prices are final for now (no GST). */
  taxTotal: number;
  total: number;
  /** Why the coupon takes nothing off, or null when it applies (or there is none). */
  couponProblem: CouponProblem | null;
}

export function priceOrder(input: PricingInput): PricingResult {
  const { lines, coupon, shipping, paymentMethod } = input;
  const subtotals = lines.map((line) => line.unitPrice * line.quantity);
  const subtotal = sum(subtotals);
  const covered = lines.map((line) => coupon !== null && covers(coupon, line));

  const couponProblem = coupon && findCouponProblem(coupon, input, subtotal, covered);
  const applied = couponProblem ? null : coupon;

  const coveredSubtotals = subtotals.map((amount, i) => (covered[i] ? amount : 0));
  const couponDiscount = applied ? discountOn(applied, sum(coveredSubtotals)) : 0;
  const couponShares = allocate(couponDiscount, coveredSubtotals);
  const left = subtotals.map((amount, i) => amount - couponShares[i]!);
  const manualDiscount = Math.min(input.manualDiscount ?? 0, sum(left));
  const manualShares = allocate(manualDiscount, left);
  const discounts = couponShares.map((share, i) => share + manualShares[i]!);
  const discountTotal = couponDiscount + manualDiscount;

  const fullFee = shipping && shippingFeeFor(shipping, subtotal - discountTotal);
  const shippingDiscount = applied?.type === CouponType.FREE_SHIPPING ? (fullFee ?? 0) : 0;
  const shippingFee = fullFee === null ? null : fullFee - shippingDiscount;
  const codFee = paymentMethod === PaymentMethod.COD ? input.codFee : 0;
  const taxTotal = 0;

  return {
    lines: lines.map(({ variantId }, i) => ({
      variantId,
      subtotal: subtotals[i]!,
      discount: discounts[i]!,
      total: subtotals[i]! - discounts[i]!,
    })),
    subtotal,
    discountTotal,
    shippingFee,
    shippingDiscount,
    manualDiscount,
    codFee,
    taxTotal,
    total: subtotal - discountTotal + (shippingFee ?? 0) + codFee + taxTotal,
    couponProblem,
  };
}

/** The first rule the coupon breaks, the most lasting reason first. */
function findCouponProblem(
  coupon: PricingCoupon,
  { now, paymentMethod }: PricingInput,
  subtotal: number,
  covered: readonly boolean[],
): CouponProblem | null {
  // A disabled coupon looks like one that never existed.
  if (!coupon.isActive) return ErrorCode.COUPON_NOT_FOUND;
  if (coupon.endsAt && now >= coupon.endsAt) return ErrorCode.COUPON_EXPIRED;
  if (coupon.usageLimitTotal !== null && coupon.timesUsed >= coupon.usageLimitTotal) {
    return ErrorCode.COUPON_USED_UP;
  }
  if (
    coupon.usageLimitPerCustomer !== null &&
    coupon.usesByCustomer >= coupon.usageLimitPerCustomer
  ) {
    return ErrorCode.COUPON_ALREADY_USED;
  }
  if (coupon.startsAt && now < coupon.startsAt) return ErrorCode.COUPON_NOT_STARTED;
  if (!covered.includes(true)) return ErrorCode.COUPON_NOT_APPLICABLE;
  if (coupon.minOrderValue !== null && subtotal < coupon.minOrderValue) {
    return ErrorCode.COUPON_MIN_ORDER;
  }
  if (
    coupon.paymentMethodRestriction !== CouponPaymentRestriction.ANY &&
    paymentMethod !== null &&
    paymentMethod !== coupon.paymentMethodRestriction
  ) {
    return ErrorCode.COUPON_PAYMENT_METHOD;
  }
  return null;
}

function covers(coupon: PricingCoupon, line: PricingLine): boolean {
  if (coupon.excludeSaleItems && line.compareAtPrice !== null) return false;
  switch (coupon.scope) {
    case CouponScope.ALL:
      return true;
    case CouponScope.CATEGORIES:
      return coupon.categoryIds.some((id) => line.categoryIds.includes(id));
    case CouponScope.PRODUCTS:
      return coupon.productIds.includes(line.productId);
  }
}

/** Off the covered items, never more than they cost. */
function discountOn(coupon: PricingCoupon, amount: number): number {
  switch (coupon.type) {
    case CouponType.PERCENTAGE:
      return Math.min(percentageOf(amount, coupon.value), coupon.maxDiscount ?? Infinity);
    case CouponType.FIXED:
      return Math.min(coupon.value, amount);
    case CouponType.FREE_SHIPPING:
      return 0;
  }
}

/** Free from the threshold on, measured after the discount. */
function shippingFeeFor(
  { fee, freeThreshold }: { fee: number; freeThreshold: number | null },
  itemsTotal: number,
): number {
  return freeThreshold !== null && itemsTotal >= freeThreshold ? 0 : fee;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
