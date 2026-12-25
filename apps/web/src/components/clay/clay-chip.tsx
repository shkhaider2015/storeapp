import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import styles from './clay-chip.module.scss';

export interface ClayChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tint?: 'primary' | 'accent' | 'success';
  /** A selectable chip (filters): announced as a toggle. */
  selected?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

/** Small pill for filters and tags. With `selected` it is a toggle button. */
export function ClayChip({
  tint = 'primary',
  selected,
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: ClayChipProps) {
  const classes = [styles.chip, styles[tint], selected && styles.selected, className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type={type} className={classes} aria-pressed={selected} {...rest}>
      {icon ? (
        <span className={styles.icon} aria-hidden>
          {icon}
        </span>
      ) : null}
      {children}
    </button>
  );
}
