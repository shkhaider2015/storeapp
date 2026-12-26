import { Limits } from '@storeapp/shared';
import * as yup from 'yup';
import { type ValidationT } from './validation';

const { EMAIL_MAX, PASSWORD_MIN, PASSWORD_MAX } = Limits;

export function email(t: ValidationT) {
  return yup
    .string()
    .trim()
    .required(t('required'))
    .email(t('email'))
    .max(EMAIL_MAX, t('maxLength', { max: EMAIL_MAX }));
}

/** New passwords: length only, no composition rules (NIST 800-63B, docs/01 §5). */
export function newPassword(t: ValidationT) {
  return yup
    .string()
    .required(t('required'))
    .min(PASSWORD_MIN, t('passwordLength', { min: PASSWORD_MIN, max: PASSWORD_MAX }))
    .max(PASSWORD_MAX, t('passwordLength', { min: PASSWORD_MIN, max: PASSWORD_MAX }));
}

export function confirmation(t: ValidationT, field: string) {
  return yup
    .string()
    .required(t('required'))
    .oneOf([yup.ref(field)], t('passwordMismatch'));
}

/** Only presence: the length rules may have changed since the password was set. */
export function currentPassword(t: ValidationT) {
  return yup
    .string()
    .required(t('required'))
    .max(PASSWORD_MAX, t('maxLength', { max: PASSWORD_MAX }));
}

export function loginSchema(t: ValidationT) {
  return yup.object({ email: email(t), password: currentPassword(t) });
}

export function forgotPasswordSchema(t: ValidationT) {
  return yup.object({ email: email(t) });
}

export function setPasswordSchema(t: ValidationT) {
  return yup.object({
    password: newPassword(t),
    confirmPassword: confirmation(t, 'password'),
  });
}

export function changePasswordSchema(t: ValidationT) {
  return yup.object({
    currentPassword: yup.string().required(t('required')),
    newPassword: newPassword(t).notOneOf([yup.ref('currentPassword')], t('passwordSame')),
    confirmPassword: confirmation(t, 'newPassword'),
  });
}

export type LoginValues = yup.InferType<ReturnType<typeof loginSchema>>;
export type SetPasswordValues = yup.InferType<ReturnType<typeof setPasswordSchema>>;
export type ChangePasswordValues = yup.InferType<ReturnType<typeof changePasswordSchema>>;
