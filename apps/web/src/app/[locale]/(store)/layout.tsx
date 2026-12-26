import { isLocale } from '@storeapp/shared';
import { getTranslations } from 'next-intl/server';
import { AntdProvider } from '@/components/common/antd-provider';
import { StoreHeader } from '@/components/store/store-header';
import { getCategories } from '@/features/storefront/server';
import { TRACK_PATH } from '@/features/storefront/store-paths';
import { Link } from '@/i18n/navigation';
import { getSiteSettings } from '@/lib/settings/public-settings';
import styles from './store-layout.module.scss';

/** Customer-facing storefront: clay styles over Ant Design's store surface. */
export default async function StoreLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  const [settings, categories] = await Promise.all([
    getSiteSettings(),
    // The menu is not worth failing every page for.
    getCategories().catch((err: Error) => {
      console.warn('[store] no categories for the menu:', err.message); // eslint-disable-line no-console
      return [];
    }),
  ]);
  const brand = isLocale(locale) ? settings.brandName[locale] : settings.brandName.en;
  const t = await getTranslations('store.layout');
  return (
    <AntdProvider surface="store">
      <a href="#main" className={styles.skipLink}>
        {t('skipToContent')}
      </a>
      <StoreHeader brand={brand} categories={categories} />
      <main id="main" className={styles.main}>
        {children}
      </main>
      <footer className={styles.footer}>
        <Link href={TRACK_PATH} className={styles.footerLink}>
          {t('track')}
        </Link>
        {t('footer', { brand, year: new Date().getFullYear() })}
      </footer>
    </AntdProvider>
  );
}
