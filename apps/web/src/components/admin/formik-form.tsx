'use client';

import { Form } from 'antd';
import { type FormikProps, getIn } from 'formik';
import { createContext, type ReactNode, useContext, useId } from 'react';

const FormIdContext = createContext('form');

/**
 * A Formik form laid out with Ant Design (vertical labels, error help). Formik owns the
 * values and validation; AntD's own form store isn't used.
 */
export function FormikForm<V>({
  formik,
  children,
  className,
  disabled,
}: {
  formik: FormikProps<V>;
  children: ReactNode;
  className?: string;
  /** Shows the values only, e.g. without the permission to change them. */
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <FormIdContext.Provider value={id}>
      <form
        onSubmit={formik.handleSubmit}
        onReset={formik.handleReset}
        noValidate
        className={className}
      >
        <Form layout="vertical" component={false} disabled={disabled}>
          {children}
        </Form>
      </form>
    </FormIdContext.Provider>
  );
}

/** Props for the control inside a FormField: id (for the label), error state. */
export interface FieldControlProps {
  id: string;
  status?: 'error';
  'aria-invalid'?: boolean;
}

/** The field's error once it was touched or the form was submitted. */
export function fieldError<V>(formik: FormikProps<V>, name: string): string | undefined {
  const error: unknown = getIn(formik.errors, name);
  const touched = Boolean(getIn(formik.touched, name)) || formik.submitCount > 0;
  return touched && typeof error === 'string' ? error : undefined;
}

/** Label, help text and error for one Formik field. */
export function FormField<V>({
  formik,
  name,
  label,
  extra,
  required,
  children,
}: {
  formik: FormikProps<V>;
  name: string;
  label: ReactNode;
  extra?: ReactNode;
  required?: boolean;
  children: (control: FieldControlProps) => ReactNode;
}) {
  const formId = useContext(FormIdContext);
  const id = `${formId}-${name.replace(/[^\w-]/g, '-')}`;
  const error = fieldError(formik, name);
  return (
    <Form.Item
      label={label}
      htmlFor={id}
      required={required}
      extra={extra}
      validateStatus={error ? 'error' : undefined}
      help={error}
    >
      {children({
        id,
        status: error ? 'error' : undefined,
        'aria-invalid': error ? true : undefined,
      })}
    </Form.Item>
  );
}
