import { type Schema } from '@storeapp/api-client';
import {
  bpsToPercentInput,
  businessDateTimeToIso,
  CouponPaymentRestriction,
  CouponScope,
  CouponType,
  isoToBusinessDateTime,
  paisaToRupeeInput,
  parsePercentInput,
  parseRupeeInput,
} from '@storeapp/shared';
import { type CouponFormValues } from '@/forms/coupon';
import { type Coupon } from './coupons-api';

const rupeesOf = (paisa: number | null | undefined) => (paisa ? paisaToRupeeInput(paisa) : '');
const timeOf = (iso: string | null | undefined) => (iso ? isoToBusinessDateTime(iso) : '');

/** What the form shows for a coupon, or for a new one. */
export function couponFormValues(coupon: Coupon | null): CouponFormValues {
  const type = coupon?.type ?? CouponType.PERCENTAGE;
  return {
    code: coupon?.code ?? '',
    description: coupon?.description ?? '',
    type,
    value:
      coupon && type === CouponType.PERCENTAGE
        ? bpsToPercentInput(coupon.value)
        : rupeesOf(coupon?.value),
    maxDiscount: rupeesOf(coupon?.maxDiscount),
    minOrderValue: rupeesOf(coupon?.minOrderValue),
    startsAt: timeOf(coupon?.startsAt),
    endsAt: timeOf(coupon?.endsAt),
    usageLimitTotal: coupon?.usageLimitTotal ?? null,
    usageLimitPerCustomer: coupon?.usageLimitPerCustomer ?? null,
    scope: coupon?.scope ?? CouponScope.ALL,
    categoryIds: coupon?.categories.map((c) => c.id) ?? [],
    productIds: coupon?.products.map((p) => p.id) ?? [],
    excludeSaleItems: coupon?.excludeSaleItems ?? false,
    paymentMethodRestriction: coupon?.paymentMethodRestriction ?? CouponPaymentRestriction.ANY,
    isActive: coupon?.isActive ?? true,
  };
}

/** Checked form values as the API takes them. Fields the type or scope hides are cleared. */
export function couponBody(values: CouponFormValues): Schema<'CreateCouponDto'> {
  const { code, description, type, scope } = values;
  const paisa = (text: string) => (text ? parseRupeeInput(text) : null);
  const instant = (local: string) => (local ? businessDateTimeToIso(local) : null);
  const value = {
    [CouponType.PERCENTAGE]: () => parsePercentInput(values.value),
    [CouponType.FIXED]: () => parseRupeeInput(values.value),
    [CouponType.FREE_SHIPPING]: () => 0,
  }[type]();
  return {
    code,
    description: description || null,
    type,
    value: value ?? 0,
    maxDiscount: type === CouponType.PERCENTAGE ? paisa(values.maxDiscount) : null,
    minOrderValue: paisa(values.minOrderValue),
    startsAt: instant(values.startsAt),
    endsAt: instant(values.endsAt),
    usageLimitTotal: values.usageLimitTotal,
    usageLimitPerCustomer: values.usageLimitPerCustomer,
    scope,
    categoryIds: scope === CouponScope.CATEGORIES ? values.categoryIds : [],
    productIds: scope === CouponScope.PRODUCTS ? values.productIds : [],
    excludeSaleItems: values.excludeSaleItems,
    paymentMethodRestriction: values.paymentMethodRestriction,
    isActive: values.isActive,
  };
}
