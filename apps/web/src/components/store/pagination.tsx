'use client';

import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { useTranslations } from 'next-intl';
import { listingSearch, type ListingParams, pageLinks } from '@/features/storefront/listing-params';
import { Link } from '@/i18n/navigation';
import styles from './pagination.module.scss';

/** Page links for a listing. Real links, so search engines and new tabs work. */
export function Pagination({
  path,
  params,
  pages,
}: {
  path: string;
  params: ListingParams;
  pages: number;
}) {
  const t = useTranslations('store.pagination');
  const { page } = params;
  if (pages <= 1) return null;
  const href = (to: number) => `${path}${listingSearch({ ...params, page: to })}`;
  return (
    <nav aria-label={t('label')} className={styles.pagination}>
      {page > 1 ? (
        <Link href={href(page - 1)} rel="prev" aria-label={t('previous')} className={styles.link}>
          <LeftOutlined className="sa-mirror" />
        </Link>
      ) : null}
      {pageLinks(page, pages).map((p, i) =>
        p === null ? (
          <span key={`gap-${i}`} aria-hidden>
            …
          </span>
        ) : (
          <Link
            key={p}
            href={href(p)}
            aria-label={t('page', { page: p })}
            aria-current={p === page ? 'page' : undefined}
            className={styles.link}
          >
            {p}
          </Link>
        ),
      )}
      {page < pages ? (
        <Link href={href(page + 1)} rel="next" aria-label={t('next')} className={styles.link}>
          <RightOutlined className="sa-mirror" />
        </Link>
      ) : null}
    </nav>
  );
}
