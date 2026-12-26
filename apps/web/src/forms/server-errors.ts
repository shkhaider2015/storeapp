import { type FormikErrors, type FormikTouched, setIn } from 'formik';
import { type ApiError } from '@/lib/api/api-error';
import { type ValidationT } from './validation';

/** class-validator rule names (error.details[].rules) → validation message keys. */
const RULE_MESSAGES: Record<string, Parameters<ValidationT>[0]> = {
  isEmail: 'email',
  isNotEmpty: 'required',
  isDefined: 'required',
  minLength: 'tooShort',
  maxLength: 'tooLong',
  matches: 'format',
  isInt: 'wholeNumber',
  min: 'outOfRange',
  max: 'outOfRange',
  arrayMinSize: 'chooseAtLeastOne',
  unique: 'taken',
  abovePrice: 'abovePrice',
  leafCategory: 'leafCategory',
  arrayMaxSize: 'tooMany',
  urduRequired: 'urduRequired',
  isPkMobile: 'mobile',
  placeholders: 'placeholders',
};

/**
 * Formik errors and touched flags for the fields the API rejected (error.details). The
 * server's message text is never shown, only a translation of the rule.
 */
export function serverFieldErrors<V>(
  error: ApiError,
  t: ValidationT,
  fields: readonly string[],
): { errors: FormikErrors<V>; touched: FormikTouched<V> } | null {
  let errors: FormikErrors<V> = {};
  let touched: FormikTouched<V> = {};
  let matched = false;
  for (const detail of error.details) {
    const field = detail.field;
    if (!field || !fields.some((f) => field === f || field.startsWith(`${f}.`))) continue;
    const rule = detail.rules?.find((r) => r in RULE_MESSAGES);
    const key = (rule && RULE_MESSAGES[rule]) || 'invalid';
    errors = setIn(errors, field, t(key)) as FormikErrors<V>;
    touched = setIn(touched, field, true) as FormikTouched<V>;
    matched = true;
  }
  return matched ? { errors, touched } : null;
}
