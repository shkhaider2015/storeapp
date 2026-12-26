'use client';

import { CloseOutlined, FilterOutlined } from '@ant-design/icons';
import {
  formatMoney,
  formatNumber,
  type Locale,
  parseNumberRange,
  ProductSort,
} from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useId, useOptimistic, useState, useTransition } from 'react';
import { ClayButton, ClayChip } from '@/components/clay';
import { localLabel, localName } from '@/features/catalog/localized';
import {
  chosenValues,
  isFiltered,
  type ListingParams,
  listingSearch,
  NO_FILTERS,
  toggleValue,
  withFilter,
} from '@/features/storefront/listing-params';
import { type Facets } from '@/features/storefront/types';
import { useRouter } from '@/i18n/navigation';
import { FilterPanel } from './filter-panel';
import styles from './listing-view.module.scss';

/**
 * A listing's filters, order and count around the products the server rendered. The URL is
 * the state: a change navigates, and shows at once while the new page loads.
 */
export function ListingView({
  path,
  params: urlParams,
  facets,
  total,
  children,
}: {
  /** The page, without locale and query. */
  path: string;
  params: ListingParams;
  facets: Facets;
  total: number;
  children: ReactNode;
}) {
  const t = useTranslations('store.listing');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [params, setParams] = useOptimistic(urlParams);
  const [open, setOpen] = useState(false);
  const panelId = useId();

  const change = (next: ListingParams) =>
    startTransition(() => {
      setParams(next);
      router.push(`${path}${listingSearch(next)}`, { scroll: false });
    });

  const sorts = Object.values(ProductSort).filter(
    (sort) => sort !== ProductSort.RELEVANCE || params.q,
  );
  const defaultSort = params.q ? ProductSort.RELEVANCE : ProductSort.NEWEST;

  return (
    <div className={styles.layout}>
      <div className={styles.toolbar}>
        <p role="status" className={styles.total}>
          {t('total', { count: total })}
        </p>
        <ClayButton
          variant="neutral"
          icon={<FilterOutlined />}
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          {t('filters')}
        </ClayButton>
        <label className={styles.sort}>
          <span>{t('sortBy')}</span>
          <select
            className={styles.select}
            value={params.sort ?? defaultSort}
            onChange={(e) => {
              const sort = e.target.value as ProductSort;
              change({ ...params, page: 1, sort: sort === defaultSort ? null : sort });
            }}
          >
            {sorts.map((sort) => (
              <option key={sort} value={sort}>
                {t(`sort.${sort}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section
        id={panelId}
        aria-label={t('filters')}
        className={`${styles.filters} ${open ? styles.open : ''}`}
      >
        <FilterPanel facets={facets} params={params} onChange={change} />
      </section>

      <div className={styles.results} aria-busy={pending}>
        {isFiltered(params) ? (
          <ActiveFilters params={params} facets={facets} locale={locale} onChange={change} />
        ) : null}
        <div className={pending ? styles.pending : undefined}>{children}</div>
      </div>
    </div>
  );
}

/** What is filtered on, each with a way to take it back. */
function ActiveFilters({
  params,
  facets,
  locale,
  onChange,
}: {
  params: ListingParams;
  facets: Facets;
  locale: Locale;
  onChange: (params: ListingParams) => void;
}) {
  const t = useTranslations('store.listing');
  const { priceMin, priceMax, inStock } = params;

  const range = (min: string | null, max: string | null) =>
    min && max
      ? t('range', { min, max })
      : min
        ? t('atLeast', { min })
        : t('atMost', { max: max! });
  const money = (paisa: number | null) => (paisa === null ? null : formatMoney(paisa, locale));

  const active: { key: string; label: string; without: ListingParams }[] = [];
  if (inStock) {
    active.push({ key: 'stock', label: t('inStock'), without: { ...params, inStock: false } });
  }
  if (priceMin !== null || priceMax !== null) {
    active.push({
      key: 'price',
      label: range(money(priceMin), money(priceMax)),
      without: { ...params, priceMin: null, priceMax: null },
    });
  }
  for (const facet of facets.attributes) {
    const { code } = facet;
    const text = params.filters[code];
    if (!text) continue;
    const unit = facet.unit ? ` ${facet.unit}` : '';
    if (facet.range) {
      const chosen = parseNumberRange(text);
      if (!chosen) continue;
      const number = (n: number | null) =>
        n === null ? null : `${formatNumber(n, locale, 2)}${unit}`;
      active.push({
        key: code,
        label: `${localName(facet, locale)}: ${range(number(chosen.min), number(chosen.max))}`,
        without: withFilter(params, code, ''),
      });
      continue;
    }
    const chosen = new Set(chosenValues(params, code));
    for (const value of facet.values) {
      if (!chosen.has(value.code)) continue;
      active.push({
        key: `${code}:${value.code}`,
        label: `${localLabel(value, locale)}${unit}`,
        without: toggleValue(params, code, value.code),
      });
    }
  }

  return (
    <ul className={styles.chips} aria-label={t('active')}>
      {active.map(({ key, label, without }) => (
        <li key={key}>
          <ClayChip
            icon={<CloseOutlined />}
            aria-label={t('remove', { filter: label })}
            onClick={() => onChange({ ...without, page: 1 })}
          >
            <bdi>{label}</bdi>
          </ClayChip>
        </li>
      ))}
      <li>
        <ClayChip tint="accent" onClick={() => onChange({ ...params, ...NO_FILTERS })}>
          {t('clear')}
        </ClayChip>
      </li>
    </ul>
  );
}
