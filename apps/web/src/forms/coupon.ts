import {
  CouponLimits as L,
  CouponPaymentRestriction,
  CouponScope,
  CouponType,
  normalizeCouponCode,
  parsePercentInput,
  parseRupeeInput,
  Patterns,
} from '@storeapp/shared';
import * as yup from 'yup';
import { optionalText, type ValidationT } from './validation';

/** As typed: percentages and rupees are text, times are Pakistan time (`YYYY-MM-DDTHH:mm`). */
export interface CouponFormValues {
  code: string;
  description: string | null;
  type: CouponType;
  value: string;
  maxDiscount: string;
  minOrderValue: string;
  startsAt: string;
  endsAt: string;
  usageLimitTotal: number | null;
  usageLimitPerCustomer: number | null;
  scope: CouponScope;
  categoryIds: string[];
  productIds: string[];
  excludeSaleItems: boolean;
  paymentMethodRestriction: CouponPaymentRestriction;
  isActive: boolean;
}

/** The same rules as `couponTermsProblems`, which the API applies, next to their fields. */
export function couponSchema(t: ValidationT) {
  const amount = () =>
    yup
      .string()
      .trim()
      .default('')
      .test('money', t('money'), (v) => !v || parseRupeeInput(v) !== null)
      .test('aboveZero', t('aboveZero'), (v) => !v || parseRupeeInput(v) !== 0)
      .test('max', t('outOfRange'), (v) => !v || (parseRupeeInput(v) ?? 0) <= L.AMOUNT_MAX);
  const limit = () =>
    yup
      .number()
      .typeError(t('wholeNumber'))
      .integer(t('wholeNumber'))
      .min(1, t('range', { min: 1, max: L.USAGE_LIMIT_MAX }))
      .max(L.USAGE_LIMIT_MAX, t('range', { min: 1, max: L.USAGE_LIMIT_MAX }))
      .nullable()
      .defined();
  const ids = (scope: CouponScope) =>
    yup
      .array(yup.string().required())
      .required()
      .when('scope', {
        is: scope,
        then: (list) =>
          list
            .min(1, t('chooseAtLeastOne'))
            .max(L.SCOPE_MAX, t('chooseAtMost', { max: L.SCOPE_MAX })),
      });

  return yup.object({
    code: yup
      .string()
      .transform((value: string | undefined) => normalizeCouponCode(value ?? ''))
      .required(t('required'))
      .matches(Patterns.COUPON_CODE, t('couponCode')),
    description: optionalText(t, L.DESCRIPTION_MAX),
    type: yup.string().oneOf(Object.values(CouponType)).required(),
    value: amount().when('type', ([type], base) => {
      if (type === CouponType.FREE_SHIPPING) return yup.string().default('');
      if (type === CouponType.FIXED) return base.required(t('required'));
      return yup
        .string()
        .trim()
        .required(t('required'))
        .test('percent', t('percent'), (v) => {
          const bps = parsePercentInput(v ?? '');
          return bps !== null && bps > 0 && bps <= L.PERCENTAGE_MAX;
        });
    }),
    maxDiscount: amount(),
    minOrderValue: amount(),
    startsAt: yup.string().default(''),
    endsAt: yup
      .string()
      .default('')
      // Same format and time zone, so the texts compare like the times.
      .test('afterStart', t('endAfterStart'), (end, { parent }) => {
        const { startsAt } = parent as CouponFormValues;
        return !end || !startsAt || end > startsAt;
      }),
    usageLimitTotal: limit(),
    usageLimitPerCustomer: limit(),
    scope: yup.string().oneOf(Object.values(CouponScope)).required(),
    categoryIds: ids(CouponScope.CATEGORIES),
    productIds: ids(CouponScope.PRODUCTS),
    excludeSaleItems: yup.boolean().required(),
    paymentMethodRestriction: yup
      .string()
      .oneOf(Object.values(CouponPaymentRestriction))
      .required(),
    isActive: yup.boolean().required(),
  });
}
