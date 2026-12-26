'use client';

import { type FormikProps } from 'formik';
import {
  ClayCheckbox,
  type ClayCheckboxProps,
  ClayInput,
  type ClayInputProps,
  ClaySelect,
  type ClaySelectProps,
  ClayTextarea,
  type ClayTextareaProps,
} from '@/components/clay';
import { fieldError } from '@/forms/field-error';

interface Bound<V> {
  formik: FormikProps<V>;
  name: string & keyof V;
}

/** A clay text field of a Formik form. */
export function TextField<V>({ formik, name, ...props }: Bound<V> & Omit<ClayInputProps, 'name'>) {
  return <ClayInput {...formik.getFieldProps(name)} {...props} error={fieldError(formik, name)} />;
}

/** A clay drop-down of a Formik form. */
export function SelectField<V>({
  formik,
  name,
  ...props
}: Bound<V> & Omit<ClaySelectProps, 'name'>) {
  return <ClaySelect {...formik.getFieldProps(name)} {...props} error={fieldError(formik, name)} />;
}

/** A clay field for a few lines of a Formik form. */
export function TextareaField<V>({
  formik,
  name,
  ...props
}: Bound<V> & Omit<ClayTextareaProps, 'name'>) {
  return (
    <ClayTextarea {...formik.getFieldProps(name)} {...props} error={fieldError(formik, name)} />
  );
}

/** A clay checkbox of a Formik form. */
export function CheckboxField<V>({
  formik,
  name,
  ...props
}: Bound<V> & Omit<ClayCheckboxProps, 'name'>) {
  return <ClayCheckbox {...formik.getFieldProps({ name, type: 'checkbox' })} {...props} />;
}
