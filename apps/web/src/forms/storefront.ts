import { parseRupeeInput } from '@storeapp/shared';
import * as yup from 'yup';
import { type ValidationT } from './validation';

/** A price or number range on a listing; both ends may stay empty. */
export function rangeSchema(t: ValidationT) {
  // The same shape as a rupee amount: digits with up to two decimals.
  const end = () =>
    yup
      .string()
      .trim()
      .default('')
      .test('number', t('number'), (value) => !value || parseRupeeInput(value) !== null);
  return yup.object({
    min: end(),
    max: end().test('order', t('rangeOrder'), (max, { parent }) => {
      const from = parseRupeeInput((parent as { min?: string }).min ?? '');
      const to = parseRupeeInput(max);
      return from === null || to === null || from <= to;
    }),
  });
}
export type RangeValues = yup.InferType<ReturnType<typeof rangeSchema>>;
