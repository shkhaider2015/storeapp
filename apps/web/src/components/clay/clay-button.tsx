import { type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import styles from './clay-button.module.scss';

export interface ClayButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** accent = calls to action ("Add to cart"); primary = main actions; neutral = secondary. */
  variant?: 'primary' | 'accent' | 'neutral';
  block?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
}

function classesFor(variant: ClayButtonProps['variant'], block: boolean, className?: string) {
  return [styles.button, styles[variant ?? 'primary'], block && styles.block, className]
    .filter(Boolean)
    .join(' ');
}

/** Puffy pill button; the label colour always passes WCAG AA on its fill. */
export function ClayButton({
  variant = 'primary',
  block = false,
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: ClayButtonProps) {
  return (
    <button type={type} className={classesFor(variant, block, className)} {...rest}>
      {icon ? (
        <span className={styles.icon} aria-hidden>
          {icon}
        </span>
      ) : null}
      {children}
    </button>
  );
}

export interface ClayButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: ClayButtonProps['variant'];
  block?: boolean;
  icon?: ReactNode;
  href: string;
  children?: ReactNode;
}

/**
 * A link that looks like a ClayButton. Paths (`/search`) keep the locale; anything else
 * (mailto:, external chat links) is used as it is.
 */
export function ClayButtonLink({
  variant = 'primary',
  block = false,
  icon,
  className,
  children,
  ...rest
}: ClayButtonLinkProps) {
  const Tag = rest.href.startsWith('/') ? Link : 'a';
  return (
    <Tag
      className={classesFor(variant, block, `${styles.link} ${className ?? ''}`.trim())}
      {...rest}
    >
      {icon ? (
        <span className={styles.icon} aria-hidden>
          {icon}
        </span>
      ) : null}
      {children}
    </Tag>
  );
}
