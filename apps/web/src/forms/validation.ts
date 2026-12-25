import { parseRupeeInput } from '@storeapp/shared';
import { type useTranslations } from 'next-intl';
import * as yup from 'yup';

/** `useTranslations('validation')`: schemas take it so every message is translated. */
export type ValidationT = ReturnType<typeof useTranslations<'validation'>>;

/** A trimmed, required string of at most `max` characters. */
export function requiredText(t: ValidationT, max: number) {
  return yup.string().trim().required(t('required')).max(max, t('maxLength', { max }));
}

/** An optional string that becomes `null` when left empty. */
export function optionalText(t: ValidationT, max: number) {
  return yup
    .string()
    .trim()
    .max(max, t('maxLength', { max }))
    .nullable()
    .transform((value: string | null) => (value ? value : null));
}

/**
 * An Urdu field that may stay empty in a draft. `isNeeded` gets the whole form and says
 * whether this field must be filled for the record to be, or stay, published.
 */
export function urduText<V>(t: ValidationT, max: number, isNeeded: (values: V) => boolean) {
  return optionalText(t, max).test(
    'urdu',
    t('urduRequired'),
    (value, context) => Boolean(value) || !isNeeded(context.parent as V),
  );
}

/** Rupees typed by staff; the form sends paisa (parseRupeeInput). */
export function rupees(t: ValidationT, { optional }: { optional: boolean }) {
  const base = yup.string().trim();
  return (optional ? base : base.required(t('required'))).test(
    'rupees',
    t('money'),
    (value) => !value || parseRupeeInput(value) !== null,
  );
}

/** A required whole number from `min` to `max`. */
export function wholeNumber(t: ValidationT, min: number, max: number) {
  return yup
    .number()
    .typeError(t('wholeNumber'))
    .required(t('required'))
    .integer(t('wholeNumber'))
    .min(min, t('range', { min, max }))
    .max(max, t('range', { min, max }));
}
