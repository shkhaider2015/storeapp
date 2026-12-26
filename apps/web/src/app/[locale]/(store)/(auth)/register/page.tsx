import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RegisterScreen } from './register-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('store.auth.register');
  return { title: t('title'), robots: { index: false } };
}

export default function RegisterPage() {
  return <RegisterScreen />;
}
