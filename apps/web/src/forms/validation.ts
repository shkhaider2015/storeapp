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
