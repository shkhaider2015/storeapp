import { type Locale } from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { localName } from '@/features/catalog/localized';
import { categoryPath } from '@/features/storefront/store-paths';
import { type StoreCategoryLink } from '@/features/storefront/types';
import { Link } from '@/i18n/navigation';
import styles from './breadcrumbs.module.scss';

/** The way back from a page: home, its categories, then the page itself (not a link). */
export function Breadcrumbs({
  categories,
  current,
}: {
  categories: readonly StoreCategoryLink[];
  current: string;
}) {
  const t = useTranslations('store.breadcrumbs');
  const locale = useLocale() as Locale;
  return (
    <nav aria-label={t('label')}>
      <ol className={styles.list}>
        <li>
          <Link href="/">{t('home')}</Link>
        </li>
        {categories.map((c) => (
          <li key={c.id}>
            <Link href={categoryPath(c.slug)}>{localName(c, locale)}</Link>
          </li>
        ))}
        <li aria-current="page">{current}</li>
      </ol>
    </nav>
  );
}
