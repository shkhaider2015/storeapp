import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LoginScreen } from './login-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.auth.login');
  return { title: t('title'), robots: { index: false } };
}

export default function LoginPage() {
  return <LoginScreen />;
}
