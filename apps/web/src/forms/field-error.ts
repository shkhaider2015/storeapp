import { type FormikProps, getIn } from 'formik';

/** The field's error once it was touched or the form was submitted. */
export function fieldError<V>(formik: FormikProps<V>, name: string): string | undefined {
  const error: unknown = getIn(formik.errors, name);
  const touched = Boolean(getIn(formik.touched, name)) || formik.submitCount > 0;
  return touched && typeof error === 'string' ? error : undefined;
}
