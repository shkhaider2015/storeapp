'use client';

import { UserOutlined } from '@ant-design/icons';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import styles from './account-link.module.scss';

/** To the customer's account. Signed-out visitors are sent to sign in by the proxy. */
export function AccountLink() {
  const t = useTranslations('store.layout');
  return (
    <Link href="/account" prefetch={false} className={styles.link} aria-label={t('account')}>
      <UserOutlined aria-hidden />
    </Link>
  );
}
