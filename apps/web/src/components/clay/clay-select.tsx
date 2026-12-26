import { forwardRef, type ReactNode, type SelectHTMLAttributes, useId } from 'react';
import styles from './clay-input.module.scss';

export interface ClaySelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  /** Shown under the field and linked with aria-describedby. */
  hint?: string;
  /** Error text; marks the field invalid. */
  error?: string;
  /** `<option>` elements. */
  children: ReactNode;
}

/** Labelled clay drop-down. A native select, so phones show their own picker. */
export const ClaySelect = forwardRef<HTMLSelectElement, ClaySelectProps>(function ClaySelect(
  { label, hint, error, id, className, children, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const hintId = hint ? `${selectId}-hint` : undefined;
  const errorId = error ? `${selectId}-error` : undefined;
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label className={styles.label} htmlFor={selectId}>
        {label}
      </label>
      <select
        ref={ref}
        id={selectId}
        className={styles.input}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        {...rest}
      >
        {children}
      </select>
      {hint ? (
        <span id={hintId} className={styles.hint}>
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} className={styles.error} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
});
