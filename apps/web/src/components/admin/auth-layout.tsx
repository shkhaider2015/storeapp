'use client';

import { Card, Typography } from 'antd';
import { type ReactNode } from 'react';
import { LocaleSwitch } from '@/components/common/locale-switch';
import { useBrandName } from '@/components/common/site-settings';
import { ThemeSwitch } from '@/components/common/theme-switch';
import styles from './auth-layout.module.scss';

/** Frame for the signed-out admin pages (sign in, reset password, accept invite). */
export function AuthLayout({ children }: { children: ReactNode }) {
  const brand = useBrandName();
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <LocaleSwitch />
        <ThemeSwitch />
      </header>
      <main className={styles.main}>
        <Typography.Title level={2} className={styles.brand}>
          {brand}
        </Typography.Title>
        <Card className={styles.card}>{children}</Card>
      </main>
    </div>
  );
}
