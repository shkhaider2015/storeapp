import { Permission } from '@storeapp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { RequirePermission } from '@/components/admin/permission-gate';
import { PhoneRiskScreen } from './phone-risk-screen';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin.phoneRisk');
  return { title: t('title') };
}

export default function PhoneRiskPage() {
  return (
    <RequirePermission any={[Permission.RISK_MANAGE]}>
      <PhoneRiskScreen />
    </RequirePermission>
  );
}
