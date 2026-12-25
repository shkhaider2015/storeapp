import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SetPasswordForm } from '@/components/admin/set-password-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.setPassword.invite');
  return { title: t('title') };
}

export default function AcceptInvitePage() {
  return <SetPasswordForm purpose="invite" />;
}
