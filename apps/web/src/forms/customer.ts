import { AddressLimits, Limits, Patterns } from '@storeapp/shared';
import { toPkMobile } from '@storeapp/shared/phone';
import * as yup from 'yup';
import { confirmation, currentPassword, email, newPassword } from './auth';
import { optionalText, requiredText, type ValidationT } from './validation';

export function mobile(t: ValidationT) {
  return yup
    .string()
    .trim()
    .required(t('required'))
    .test('mobile', t('mobile'), (value) => !value || toPkMobile(value) !== null);
}

function code(t: ValidationT) {
  return yup.string().trim().required(t('required')).matches(Patterns.OTP_CODE, t('otpCode'));
}

export function registerSchema(t: ValidationT) {
  return yup.object({
    fullName: requiredText(t, Limits.PERSON_NAME_MAX),
    email: email(t),
    password: newPassword(t),
    confirmPassword: confirmation(t, 'password'),
  });
}

/** An email address or a mobile number in one field. */
function identifier(t: ValidationT) {
  return yup
    .string()
    .trim()
    .required(t('required'))
    .test('identifier', t('identifier'), (value) => {
      if (!value) return true;
      return value.includes('@')
        ? yup.string().email().max(Limits.EMAIL_MAX).isValidSync(value)
        : toPkMobile(value) !== null;
    });
}

export function customerLoginSchema(t: ValidationT) {
  return yup.object({ identifier: identifier(t), password: currentPassword(t) });
}

export function identifierSchema(t: ValidationT) {
  return yup.object({ identifier: identifier(t) });
}

export function phoneSchema(t: ValidationT) {
  return yup.object({ phone: mobile(t) });
}

export function customerEmailSchema(t: ValidationT) {
  return yup.object({ email: email(t) });
}

/** The code we texted, and a new password when it is for a reset. */
export function codeSchema(t: ValidationT, { withPassword }: { withPassword: boolean }) {
  return yup.object({
    code: code(t),
    password: withPassword ? newPassword(t) : yup.string().default(''),
    confirmPassword: withPassword ? confirmation(t, 'password') : yup.string().default(''),
  });
}

export function profileSchema(t: ValidationT) {
  return yup.object({
    fullName: requiredText(t, Limits.PERSON_NAME_MAX),
    preferredLocale: yup.string().oneOf(['en', 'ur']).required(t('required')),
  });
}

/** Customers who only used codes set their first password without a current one. */
export function customerPasswordSchema(t: ValidationT, { hasPassword }: { hasPassword: boolean }) {
  return yup.object({
    currentPassword: hasPassword ? currentPassword(t) : yup.string().default(''),
    newPassword: hasPassword
      ? newPassword(t).notOneOf([yup.ref('currentPassword')], t('passwordSame'))
      : newPassword(t),
    confirmPassword: confirmation(t, 'newPassword'),
  });
}

/** Where to deliver: the same for a saved address and at the checkout. */
export function placeFields(t: ValidationT) {
  return {
    cityId: yup.string().required(t('required')),
    area: optionalText(t, AddressLimits.AREA_MAX),
    addressLine1: requiredText(t, AddressLimits.LINE_MAX),
    addressLine2: optionalText(t, AddressLimits.LINE_MAX),
    landmark: optionalText(t, AddressLimits.LANDMARK_MAX),
    postalCode: yup
      .string()
      .trim()
      .test('postalCode', t('postalCode'), (value) => !value || Patterns.POSTAL_CODE.test(value)),
  };
}

export interface PlaceValues {
  cityId: string;
  area: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  postalCode: string;
}

export function addressSchema(t: ValidationT) {
  return yup.object({
    label: optionalText(t, AddressLimits.LABEL_MAX),
    fullName: requiredText(t, Limits.PERSON_NAME_MAX),
    phoneE164: mobile(t),
    ...placeFields(t),
    isDefault: yup.boolean().required(),
  });
}

export interface AddressValues extends PlaceValues {
  label: string;
  fullName: string;
  phoneE164: string;
  isDefault: boolean;
}
