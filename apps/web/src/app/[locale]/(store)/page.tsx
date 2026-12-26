import { type Locale } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ClayButtonLink, ClayCard } from '@/components/clay';
import { CategoryTiles } from '@/components/store/category-tiles';
import { ProductGrid } from '@/components/store/product-grid';
import { getCategories, getFeaturedProducts, getNewProducts } from '@/features/storefront/server';
import { SEARCH_PATH } from '@/features/storefront/store-paths';
import { type StoreProductCard } from '@/features/storefront/types';
import { pageMetadata } from '@/lib/seo/alternates';
import { getSiteSettings } from '@/lib/settings/public-settings';
import styles from './home.module.scss';

export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const brand = (await getSiteSettings()).brandName[locale];
  const t = await getTranslations('store.home');
  const metadata = pageMetadata({
    locale,
    path: '',
    title: brand,
    description: t('hero.description'),
    siteName: brand,
  });
  return { ...metadata, title: { absolute: brand } };
}

const FEATURES = ['languages', 'payments', 'tracking'] as const;

/** Storefront home. The banner is a fixed welcome until content management (Phase 19). */
export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const locale = (await params).locale as Locale;
  const [settings, categories, featured, newest, t] = await Promise.all([
    getSiteSettings(),
    getCategories(),
    getFeaturedProducts(),
    getNewProducts(),
    getTranslations('store.home'),
  ]);
  const brand = settings.brandName[locale];
  const { email, whatsappE164 } = settings.contact;
  const top = categories.filter((c) => !c.parentId);

  const products = (id: string, title: string, items: StoreProductCard[]) =>
    items.length ? (
      <section className={styles.section} aria-labelledby={id}>
        <h2 id={id} className={styles.sectionTitle}>
          {title}
        </h2>
        <ProductGrid products={items} />
      </section>
    ) : null;

  return (
    <>
      <ClayCard
        as="section"
        elevation={2}
        tint="primary"
        className={styles.hero}
        aria-labelledby="home-title"
      >
        <h1 id="home-title" className={styles.title}>
          {t('hero.title', { brand })}
        </h1>
        <p className={styles.lead}>{t('hero.description')}</p>
        <div className={styles.actions}>
          {newest.length ? (
            <ClayButtonLink variant="accent" href={SEARCH_PATH}>
              {t('hero.browse')}
            </ClayButtonLink>
          ) : null}
          {whatsappE164 ? (
            <ClayButtonLink
              variant="neutral"
              href={`https://wa.me/${whatsappE164.replace(/\D/g, '')}`}
              rel="noopener noreferrer"
              target="_blank"
            >
              {t('contact.whatsapp')}
            </ClayButtonLink>
          ) : null}
          {email ? (
            <ClayButtonLink variant="neutral" href={`mailto:${email}`}>
              {t('contact.email')}
            </ClayButtonLink>
          ) : null}
        </div>
      </ClayCard>

      {top.length ? (
        <section className={styles.section} aria-labelledby="categories-title">
          <h2 id="categories-title" className={styles.sectionTitle}>
            {t('categories')}
          </h2>
          <CategoryTiles categories={top} label={t('categories')} />
        </section>
      ) : null}
      {products('featured-title', t('featured'), featured)}
      {products('new-title', t('new'), newest)}

      <section className={styles.section} aria-labelledby="features-title">
        <h2 id="features-title" className={styles.sectionTitle}>
          {t('features.title')}
        </h2>
        <div className={styles.grid}>
          {FEATURES.map((feature) => (
            <ClayCard key={feature} as="article" className={styles.feature}>
              <h3 className={styles.featureTitle}>{t(`features.${feature}.title`)}</h3>
              <p className={styles.featureText}>{t(`features.${feature}.description`)}</p>
            </ClayCard>
          ))}
        </div>
      </section>
    </>
  );
}
