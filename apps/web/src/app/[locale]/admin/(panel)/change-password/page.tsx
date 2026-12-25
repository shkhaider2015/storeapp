import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ChangePasswordForm } from './change-password-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.changePassword');
  return { title: t('title') };
}

export default function ChangePasswordPage() {
  return <ChangePasswordForm />;
}
