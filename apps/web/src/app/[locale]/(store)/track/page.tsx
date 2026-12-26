import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ClayCard } from '@/components/clay';
import styles from '@/components/store/store-form.module.scss';
import { TrackLookupForm } from '@/components/store/track-lookup-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.track');
  return { title: t('lookup.title') };
}

export default async function TrackPage() {
  const t = await getTranslations('store.track.lookup');
  return (
    <div className={styles.page}>
      <ClayCard as="section" className={styles.card}>
        <h1 className={styles.title}>{t('title')}</h1>
        <p className={styles.lead}>{t('lead')}</p>
        <TrackLookupForm />
      </ClayCard>
    </div>
  );
}
