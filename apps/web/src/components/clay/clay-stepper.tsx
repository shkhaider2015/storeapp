import styles from './clay-stepper.module.scss';

export interface ClayStepperProps {
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
  /** What is counted, for screen readers. */
  label: string;
  decreaseLabel: string;
  increaseLabel: string;
  disabled?: boolean;
}

/** A small whole number with − and +. The buttons keep the focus at both ends. */
export function ClayStepper({
  value,
  min = 1,
  max,
  onChange,
  label,
  decreaseLabel,
  increaseLabel,
  disabled = false,
}: ClayStepperProps) {
  const step = (by: 1 | -1, name: string, sign: string) => {
    const next = value + by;
    const blocked = disabled || next < min || next > max;
    return (
      <button
        type="button"
        className={styles.button}
        aria-label={name}
        aria-disabled={blocked || undefined}
        onClick={() => {
          if (!blocked) onChange(next);
        }}
      >
        <span aria-hidden>{sign}</span>
      </button>
    );
  };
  return (
    <div role="group" aria-label={label} className={styles.stepper}>
      {step(-1, decreaseLabel, '−')}
      <span aria-live="polite" className={styles.value}>
        {value}
      </span>
      {step(1, increaseLabel, '+')}
    </div>
  );
}
