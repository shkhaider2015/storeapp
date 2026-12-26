import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { VerifyEmailScreen } from './verify-email-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.auth.verify');
  return { title: t('title'), robots: { index: false } };
}

export default function VerifyEmailPage() {
  return <VerifyEmailScreen />;
}
