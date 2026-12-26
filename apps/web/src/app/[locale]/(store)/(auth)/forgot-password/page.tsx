import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ForgotPasswordScreen } from './forgot-password-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.auth.forgot');
  return { title: t('title'), robots: { index: false } };
}

export default function ForgotPasswordPage() {
  return <ForgotPasswordScreen />;
}
