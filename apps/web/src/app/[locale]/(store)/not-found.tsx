import { getTranslations } from 'next-intl/server';
import { NotFoundView } from '@/components/common/not-found-view';

/** A product or category that doesn't exist (any more), with the store around it. */
export default async function StoreNotFound() {
  const t = await getTranslations('common.notFound');
  return (
    <NotFoundView as="div" title={t('title')} description={t('description')} home={t('home')} />
  );
}
