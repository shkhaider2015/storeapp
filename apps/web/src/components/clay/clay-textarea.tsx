import { forwardRef, type TextareaHTMLAttributes, useId } from 'react';
import styles from './clay-input.module.scss';

export interface ClayTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  /** Shown under the field and linked with aria-describedby. */
  hint?: string;
  /** Error text; marks the field invalid. */
  error?: string;
}

/** Labelled clay field for a few lines of text: inset look with a visible ≥ 3:1 border. */
export const ClayTextarea = forwardRef<HTMLTextAreaElement, ClayTextareaProps>(
  function ClayTextarea({ label, hint, error, id, className, ...rest }, ref) {
    const autoId = useId();
    const inputId = id ?? autoId;
    const hintId = hint ? `${inputId}-hint` : undefined;
    const errorId = error ? `${inputId}-error` : undefined;
    return (
      <div className={[styles.field, className].filter(Boolean).join(' ')}>
        <label className={styles.label} htmlFor={inputId}>
          {label}
        </label>
        <textarea
          ref={ref}
          id={inputId}
          rows={3}
          className={`${styles.input} ${styles.area}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
          {...rest}
        />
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
  },
);
