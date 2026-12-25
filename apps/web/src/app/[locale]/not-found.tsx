import { getTranslations } from 'next-intl/server';
import { NotFoundView } from '@/components/common/not-found-view';

export default async function NotFound() {
  const t = await getTranslations('common.notFound');
  return <NotFoundView title={t('title')} description={t('description')} home={t('home')} />;
}
