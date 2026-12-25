'use client';

import { Input, InputNumber } from 'antd';
import { type FormikProps, getIn } from 'formik';
import { type ReactNode } from 'react';
import { FormField } from './formik-form';
import styles from './number-fields.module.scss';

interface FieldProps<V> {
  formik: FormikProps<V>;
  name: string;
  label: ReactNode;
  extra?: ReactNode;
  required?: boolean;
}

/** An amount in rupees as typed; the form sends paisa (`parseRupeeInput`). */
export function MoneyField<V>({ disabled, ...props }: FieldProps<V> & { disabled?: boolean }) {
  return (
    <FormField {...props}>
      {(control) => (
        <Input
          {...control}
          {...props.formik.getFieldProps<string>(props.name)}
          disabled={disabled}
          inputMode="decimal"
          autoComplete="off"
          dir="ltr"
        />
      )}
    </FormField>
  );
}

/**
 * A number, or null while empty. Negative ones only with a lower `min`. Decimals are not
 * rounded away: the schema says when a whole number is needed.
 */
export function NumberField<V>({
  min = 0,
  unit,
  ...props
}: FieldProps<V> & { min?: number; unit?: string | null }) {
  const { formik, name } = props;
  return (
    <FormField {...props}>
      {(control) => (
        <InputNumber<number>
          {...control}
          className={styles.full}
          value={getIn(formik.values, name) as number | null}
          min={min}
          suffix={unit}
          onChange={(next) => void formik.setFieldValue(name, next ?? null)}
          onBlur={() => void formik.setFieldTouched(name)}
        />
      )}
    </FormField>
  );
}
