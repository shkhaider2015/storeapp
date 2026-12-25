import { type HTMLAttributes, type ReactNode } from 'react';
import styles from './clay-card.module.scss';

export interface ClayCardProps extends HTMLAttributes<HTMLElement> {
  /** 1 = cards and panels, 2 = raised. */
  elevation?: 1 | 2;
  /** Pastel tint from the palette; none = surface. */
  tint?: 'none' | 'primary' | 'accent' | 'success';
  as?: 'div' | 'section' | 'article';
  children: ReactNode;
}

/** Soft clay panel for storefront content (docs/10 §4). */
export function ClayCard({
  elevation = 1,
  tint = 'none',
  as: Tag = 'div',
  className,
  children,
  ...rest
}: ClayCardProps) {
  const classes = [styles.card, styles[`elevation${elevation}`], styles[`tint-${tint}`], className]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag className={classes} {...rest}>
      {children}
    </Tag>
  );
}
