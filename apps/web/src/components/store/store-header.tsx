import { LocaleSwitch } from '@/components/common/locale-switch';
import { ThemeSwitch } from '@/components/common/theme-switch';
import { Link } from '@/i18n/navigation';
import styles from './store-header.module.scss';

/** Storefront header: brand, language and theme. Cart, search and account come later. */
export function StoreHeader({ brand }: { brand: string }) {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand}>
          {brand}
        </Link>
        <div className={styles.actions}>
          <LocaleSwitch />
          <ThemeSwitch />
        </div>
      </div>
    </header>
  );
}
