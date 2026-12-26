import { forwardRef, type InputHTMLAttributes, type ReactNode, useId } from 'react';
import styles from './clay-radio.module.scss';

export interface ClayRadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  /** A second line, linked with aria-describedby: what choosing it means, or why it is off. */
  hint?: ReactNode;
}

/** One of several choices, as a clay panel; the whole panel is the target. */
export const ClayRadio = forwardRef<HTMLInputElement, ClayRadioProps>(function ClayRadio(
  { label, hint, id, className, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  return (
    <div className={[styles.option, className].filter(Boolean).join(' ')}>
      <input
        ref={ref}
        id={inputId}
        type="radio"
        className={styles.dot}
        aria-describedby={hintId}
        {...rest}
      />
      <label className={styles.label} htmlFor={inputId}>
        {label}
      </label>
      {hint ? (
        <span id={hintId} className={styles.hint}>
          {hint}
        </span>
      ) : null}
    </div>
  );
});
