import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AdminHome } from './admin-home';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.home');
  return { title: t('title') };
}

export default function AdminHomePage() {
  return <AdminHome />;
}
