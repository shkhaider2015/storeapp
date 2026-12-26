import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { STAGE_PERMISSIONS } from '@/features/fulfillment/stages';
import { TaskScreen } from './task-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.fulfillment');
  return { title: t('title') };
}

export default async function TaskPage({
  params,
}: PageProps<'/[locale]/admin/fulfillment/tasks/[id]'>) {
  const { id } = await params;
  return (
    <RequirePermission any={STAGE_PERMISSIONS}>
      <TaskScreen id={id} />
    </RequirePermission>
  );
}
