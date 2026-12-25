import { isLocale } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ClayButtonLink, ClayCard, ClayChip } from '@/components/clay';
import { getSiteSettings } from '@/lib/settings/public-settings';
import styles from './home.module.scss';

export async function generateMetadata({ params }: PageProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  const settings = await getSiteSettings();
  const brand = isLocale(locale) ? settings.brandName[locale] : settings.brandName.en;
  const t = await getTranslations('store.home');
  return { title: { absolute: brand }, description: t('hero.description') };
}

const FEATURES = ['languages', 'payments', 'tracking'] as const;

/** Storefront home. Until the catalogue exists (Phase 7) it introduces the store. */
export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  const settings = await getSiteSettings();
  const brand = isLocale(locale) ? settings.brandName[locale] : settings.brandName.en;
  const t = await getTranslations('store.home');
  const { email, whatsappE164 } = settings.contact;

  return (
    <>
      <ClayCard
        as="section"
        elevation={2}
        tint="primary"
        className={styles.hero}
        aria-labelledby="home-title"
      >
        <ClayChip tint="accent">{t('hero.badge')}</ClayChip>
        <h1 id="home-title" className={styles.title}>
          {t('hero.title', { brand })}
        </h1>
        <p className={styles.lead}>{t('hero.description')}</p>
        {email || whatsappE164 ? (
          <div className={styles.actions}>
            {whatsappE164 ? (
              <ClayButtonLink
                variant="accent"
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
        ) : null}
      </ClayCard>
      <section className={styles.features} aria-labelledby="features-title">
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
