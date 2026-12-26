'use client';

import { Skeleton } from 'antd';
import { useEffect } from 'react';
import { usePermissions } from '@/components/admin/use-permissions';
import { firstStage, stagePath } from '@/features/fulfillment/stages';
import { useRouter } from '@/i18n/navigation';

/** Opens the first queue this person works on. */
export function ToFirstQueue() {
  const router = useRouter();
  const { has } = usePermissions();
  const stage = firstStage(has);
  useEffect(() => {
    if (stage) router.replace(stagePath(stage));
  }, [stage, router]);
  return <Skeleton active />;
}
