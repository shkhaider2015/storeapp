import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { TemplatesScreen } from './templates-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.messageTemplates');
  return { title: t('title') };
}

export default function MessageTemplatesPage() {
  return (
    <RequirePermission any={[Permission.TEMPLATES_MANAGE]}>
      <TemplatesScreen />
    </RequirePermission>
  );
}
