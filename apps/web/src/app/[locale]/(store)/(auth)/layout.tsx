import { type ReactNode } from 'react';
import { ClayCard } from '@/components/clay';
import styles from '@/components/store/store-form.module.scss';

/** One narrow card for every sign-in page. */
export default function CustomerAuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <ClayCard as="section" className={styles.card}>
        {children}
      </ClayCard>
    </div>
  );
}
