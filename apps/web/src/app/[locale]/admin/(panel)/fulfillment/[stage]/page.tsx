import { STAGE_RULES } from '@storeapp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { stageFromPath } from '@/features/fulfillment/stages';
import { QueueScreen } from './queue-screen';

type Props = PageProps<'/[locale]/admin/fulfillment/[stage]'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const stage = stageFromPath((await params).stage);
  const t = await getTranslations('admin.fulfillment');
  return { title: stage ? t(`stage.${stage}`) : t('title') };
}

export default async function QueuePage({ params }: Props) {
  const stage = stageFromPath((await params).stage);
  if (!stage) notFound();
  return (
    <RequirePermission any={[STAGE_RULES[stage].permission]}>
      <QueueScreen stage={stage} />
    </RequirePermission>
  );
}
