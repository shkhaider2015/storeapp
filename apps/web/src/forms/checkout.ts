import {
  CustomerCancelReason,
  Limits,
  normalizeOrderNumber,
  OrderLimits,
  Patterns,
  PaymentMethod,
} from '@storeapp/shared';
import { toPkMobile } from '@storeapp/shared/phone';
import * as yup from 'yup';
import { mobile, placeFields, type PlaceValues } from './customer';
import { optionalText, requiredText, type ValidationT } from './validation';

export interface CheckoutValues extends PlaceValues {
  fullName: string;
  phone: string;
  email: string;
  /** Of whoever is at the door, when it is another one. */
  courierPhone: string;
  customerNote: string;
  paymentMethod: PaymentMethod;
}

export function checkoutSchema(t: ValidationT) {
  return yup.object({
    fullName: requiredText(t, Limits.PERSON_NAME_MAX),
    phone: mobile(t),
    email: optionalText(t, Limits.EMAIL_MAX).email(t('email')),
    courierPhone: yup
      .string()
      .trim()
      .test('mobile', t('mobile'), (value) => !value || toPkMobile(value) !== null),
    ...placeFields(t),
    customerNote: optionalText(t, OrderLimits.NOTE_MAX),
    paymentMethod: yup.string().oneOf(Object.values(PaymentMethod)).required(t('required')),
  });
}

/** Where the API's names for the fields differ from the form's. */
const API_FIELDS: Record<string, keyof CheckoutValues> = { 'address.phone': 'courierPhone' };

/** `address.area` → `area`, so that what the API refuses shows next to its field. */
export function checkoutField(apiField: string): string {
  return API_FIELDS[apiField] ?? apiField.replace(/^address\./, '');
}

export function cancelOrderSchema(t: ValidationT) {
  return yup.object({
    reason: yup
      .string()
      .oneOf(Object.values(CustomerCancelReason), t('required'))
      .required(t('required')),
    note: optionalText(t, OrderLimits.NOTE_MAX),
  });
}

export function trackLookupSchema(t: ValidationT) {
  return yup.object({
    orderNumber: yup
      .string()
      .trim()
      .required(t('required'))
      .test(
        'orderNumber',
        t('orderNumber'),
        (value) => !value || Patterns.ORDER_NUMBER.test(normalizeOrderNumber(value)),
      ),
    phone: mobile(t),
  });
}
