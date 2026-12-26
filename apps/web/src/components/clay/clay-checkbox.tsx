import { forwardRef, type InputHTMLAttributes, type ReactNode, useId } from 'react';
import styles from './clay-checkbox.module.scss';

export interface ClayCheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
}

/** Clay checkbox; the whole row is the target. */
export const ClayCheckbox = forwardRef<HTMLInputElement, ClayCheckboxProps>(function ClayCheckbox(
  { label, id, className, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <label className={[styles.row, className].filter(Boolean).join(' ')} htmlFor={inputId}>
      <input ref={ref} id={inputId} type="checkbox" className={styles.box} {...rest} />
      <span>{label}</span>
    </label>
  );
});
