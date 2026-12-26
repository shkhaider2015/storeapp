import { type ReactNode } from 'react';
import styles from './notice.module.scss';

/** A short message above a form or in place of one. Errors are announced at once. */
export function Notice({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: 'info' | 'success' | 'error';
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={[styles.notice, styles[tone], className].filter(Boolean).join(' ')}
    >
      {title ? <strong className={styles.title}>{title}</strong> : null}
      {children}
    </div>
  );
}
