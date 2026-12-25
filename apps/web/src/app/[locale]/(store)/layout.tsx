import { isLocale } from '@storeapp/shared';
import { getTranslations } from 'next-intl/server';
import { AntdProvider } from '@/components/common/antd-provider';
import { StoreHeader } from '@/components/store/store-header';
import { getSiteSettings } from '@/lib/settings/public-settings';
import styles from './store-layout.module.scss';

/** Customer-facing storefront: clay styles over Ant Design's store surface. */
export default async function StoreLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  const settings = await getSiteSettings();
  const brand = isLocale(locale) ? settings.brandName[locale] : settings.brandName.en;
  const t = await getTranslations('store.layout');
  return (
    <AntdProvider surface="store">
      <a href="#main" className={styles.skipLink}>
        {t('skipToContent')}
      </a>
      <StoreHeader brand={brand} />
      <main id="main" className={styles.main}>
        {children}
      </main>
      <footer className={styles.footer}>
        {t('footer', { brand, year: new Date().getFullYear() })}
      </footer>
    </AntdProvider>
  );
}
