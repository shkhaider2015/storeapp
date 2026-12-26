import { type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { Suspense } from 'react';
import { LocaleSwitch } from '@/components/common/locale-switch';
import { ThemeSwitch } from '@/components/common/theme-switch';
import { localName } from '@/features/catalog/localized';
import { categoryPath } from '@/features/storefront/store-paths';
import { type StoreCategory } from '@/features/storefront/types';
import { Link } from '@/i18n/navigation';
import { AccountLink } from './account-link';
import { CartLink } from './cart-link';
import { SearchBox } from './search-box';
import styles from './store-header.module.scss';

/** Storefront header: brand, search, top categories, language, theme, account and cart. */
export function StoreHeader({
  brand,
  categories,
}: {
  brand: string;
  /** All visible ones; the top level is shown. */
  categories: readonly StoreCategory[];
}) {
  const t = useTranslations('store.layout');
  const locale = useLocale() as Locale;
  const top = categories.filter((c) => !c.parentId);
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href="/" className={styles.brand}>
          {brand}
        </Link>
        <div className={styles.search}>
          <Suspense>
            <SearchBox />
          </Suspense>
        </div>
        <div className={styles.actions}>
          <LocaleSwitch />
          <ThemeSwitch />
          <AccountLink />
          <CartLink />
        </div>
        {top.length ? (
          <nav aria-label={t('categories')} className={styles.nav}>
            <ul className={styles.categories}>
              {top.map((c) => (
                <li key={c.id}>
                  <Link href={categoryPath(c.slug)} className={styles.category}>
                    {localName(c, locale)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>
    </header>
  );
}
