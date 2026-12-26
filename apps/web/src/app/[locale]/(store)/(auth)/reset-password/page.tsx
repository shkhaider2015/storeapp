import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ResetPasswordScreen } from './reset-password-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.auth.reset');
  return { title: t('title'), robots: { index: false } };
}

export default function ResetPasswordPage() {
  return <ResetPasswordScreen />;
}
