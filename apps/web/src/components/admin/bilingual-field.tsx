'use client';

import { type Locale, LOCALES } from '@storeapp/shared';
import { Input } from 'antd';
import { type FormikProps, getIn } from 'formik';
import { useTranslations } from 'next-intl';
import { type ChangeEvent } from 'react';
import styles from './bilingual-field.module.scss';
import { FormField } from './formik-form';

const SUFFIX: Record<Locale, string> = { en: 'En', ur: 'Ur' };

/**
 * English and Urdu inputs side by side for the pair `${name}En` / `${name}Ur`. Urdu may
 * stay empty in a draft; a note says when it is still needed to publish.
 */
export function BilingualField<V>({
  formik,
  name,
  label,
  required = false,
  urduOptional = false,
  multiline = false,
  onEnglishChange,
}: {
  formik: FormikProps<V>;
  /** Base name, e.g. `name` for `nameEn` and `nameUr`. */
  name: string;
  label: string;
  /** English must be filled, and Urdu before publishing. */
  required?: boolean;
  /** The Urdu is never needed, so its absence is not pointed out. */
  urduOptional?: boolean;
  multiline?: boolean;
  /** E.g. to suggest a slug or code from the English text. */
  onEnglishChange?: (text: string) => void;
}) {
  const t = useTranslations('admin.bilingual');
  const tLocale = useTranslations('common.locale.name');
  const text = (locale: Locale) =>
    ((getIn(formik.values, `${name}${SUFFIX[locale]}`) as string | null | undefined) ?? '').trim();
  const missingUrdu = !urduOptional && text('en') !== '' && text('ur') === '';

  return (
    <div className={styles.pair}>
      {LOCALES.map((locale) => {
        const field = `${name}${SUFFIX[locale]}`;
        return (
          <FormField
            key={locale}
            formik={formik}
            name={field}
            label={t('label', { label, language: tLocale(locale) })}
            required={required && locale === 'en'}
            extra={locale === 'ur' && missingUrdu ? t('missingUrdu') : undefined}
          >
            {(control) => {
              const input = formik.getFieldProps<string | null>(field);
              const props = {
                ...control,
                ...input,
                value: (getIn(formik.values, field) as string | null) ?? '',
                lang: locale,
                dir: locale === 'ur' ? 'rtl' : 'ltr',
                autoComplete: 'off',
                onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                  input.onChange(event);
                  if (locale === 'en') onEnglishChange?.(event.target.value);
                },
              } as const;
              return multiline ? (
                <Input.TextArea {...props} autoSize={{ minRows: 2, maxRows: 8 }} />
              ) : (
                <Input {...props} />
              );
            }}
          </FormField>
        );
      })}
    </div>
  );
}
