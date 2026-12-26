'use client';

import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { ClayButton } from '@/components/clay';
import { rangeSchema, type RangeValues } from '@/forms/storefront';
import styles from './range-filter.module.scss';

/** Lowest and highest value of a filter, as typed; '' means no limit. */
export function RangeFilter({
  name,
  unit,
  bounds,
  value,
  onApply,
}: {
  /** What is limited, e.g. "Price", for the labels. */
  name: string;
  unit: string | null;
  /** The values there are, shown as hints. */
  bounds: RangeValues;
  value: RangeValues;
  onApply: (value: RangeValues) => void;
}) {
  const t = useTranslations('store.filters');
  const tv = useTranslations('validation');
  const formik = useFormik<RangeValues>({
    initialValues: value,
    enableReinitialize: true,
    validationSchema: rangeSchema(tv),
    onSubmit: (values) => onApply({ min: values.min.trim(), max: values.max.trim() }),
  });
  const error = formik.submitCount > 0 ? (formik.errors.min ?? formik.errors.max) : undefined;

  const field = (key: 'min' | 'max') => (
    <label className={styles.field}>
      <span className={styles.label}>{t(key)}</span>
      <input
        {...formik.getFieldProps(key)}
        className={styles.input}
        inputMode="decimal"
        autoComplete="off"
        dir="ltr"
        placeholder={bounds[key]}
        aria-label={t(key === 'min' ? 'minOf' : 'maxOf', { name })}
        aria-invalid={error ? true : undefined}
      />
    </label>
  );
  return (
    <form onSubmit={formik.handleSubmit} noValidate>
      <div className={styles.row}>
        {field('min')}
        {field('max')}
        {unit ? <bdi className={styles.unit}>{unit}</bdi> : null}
      </div>
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      <ClayButton
        type="submit"
        variant="neutral"
        block
        aria-label={t('applyOf', { name })}
        className={styles.apply}
      >
        {t('apply')}
      </ClayButton>
    </form>
  );
}
