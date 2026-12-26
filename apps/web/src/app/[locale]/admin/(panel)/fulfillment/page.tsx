import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { STAGE_PERMISSIONS } from '@/features/fulfillment/stages';
import { ToFirstQueue } from './to-first-queue';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.fulfillment');
  return { title: t('title') };
}

export default function FulfillmentPage() {
  return (
    <RequirePermission any={STAGE_PERMISSIONS}>
      <ToFirstQueue />
    </RequirePermission>
  );
}
