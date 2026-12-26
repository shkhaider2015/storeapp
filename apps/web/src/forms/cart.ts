import { normalizeCouponCode, Patterns } from '@storeapp/shared';
import * as yup from 'yup';
import { type ValidationT } from './validation';

/** The code a customer types; it is stored and compared in upper case. */
export function applyCouponSchema(t: ValidationT) {
  return yup.object({
    code: yup
      .string()
      .transform((value: string | undefined) => normalizeCouponCode(value ?? ''))
      .required(t('required'))
      .matches(Patterns.COUPON_CODE, t('couponCode')),
  });
}
