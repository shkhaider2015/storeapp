'use client';

import {
  FilterDisplay,
  formatNumberRange,
  type Locale,
  paisaToRupeeInput,
  parseNumberRange,
  parseRupeeInput,
} from '@storeapp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { type CSSProperties } from 'react';
import { localLabel, localName } from '@/features/catalog/localized';
import {
  chosenValues,
  type ListingParams,
  toggleValue,
  withFilter,
} from '@/features/storefront/listing-params';
import { type Facet, type Facets } from '@/features/storefront/types';
import styles from './filter-panel.module.scss';
import { RangeFilter } from './range-filter';

interface FilterProps {
  params: ListingParams;
  onChange: (params: ListingParams) => void;
}

/**
 * The filters of a listing. They come entirely from the category's attributes (docs/02 §4):
 * nothing here knows about sizes or perfumes.
 */
export function FilterPanel({ facets, params, onChange }: FilterProps & { facets: Facets }) {
  const t = useTranslations('store.filters');
  const { priceMin, priceMax, inStock } = params;
  const rupees = (paisa: number | null) => (paisa === null ? '' : paisaToRupeeInput(paisa));
  const showPrice =
    facets.price && (facets.price.min < facets.price.max || priceMin !== null || priceMax !== null);

  return (
    <div className={styles.panel}>
      <label className={styles.option}>
        <input
          type="checkbox"
          checked={inStock}
          onChange={() => onChange({ ...params, page: 1, inStock: !inStock })}
        />
        <span className={styles.name}>{t('inStock')}</span>
        <Count value={facets.inStock} />
      </label>

      {showPrice ? (
        <fieldset className={styles.group}>
          <legend className={styles.title}>{t('price')}</legend>
          <RangeFilter
            name={t('price')}
            unit={t('rupees')}
            bounds={{ min: rupees(facets.price!.min), max: rupees(facets.price!.max) }}
            value={{ min: rupees(priceMin), max: rupees(priceMax) }}
            onApply={({ min, max }) =>
              onChange({
                ...params,
                page: 1,
                priceMin: parseRupeeInput(min),
                priceMax: parseRupeeInput(max),
              })
            }
          />
        </fieldset>
      ) : null}

      {facets.attributes.map((facet) => (
        <AttributeFilter key={facet.code} facet={facet} params={params} onChange={onChange} />
      ))}
    </div>
  );
}

function AttributeFilter({ facet, params, onChange }: FilterProps & { facet: Facet }) {
  const locale = useLocale() as Locale;
  const { code, unit, display, range, values } = facet;
  const name = localName(facet, locale);

  let content;
  if (display === FilterDisplay.RANGE) {
    if (!range) return null;
    const chosen = parseNumberRange(params.filters[code] ?? '');
    const text = (n: number | null | undefined) => (n === null || n === undefined ? '' : `${n}`);
    content = (
      <RangeFilter
        name={name}
        unit={unit}
        bounds={{ min: text(range.min), max: text(range.max) }}
        value={{ min: text(chosen?.min), max: text(chosen?.max) }}
        onApply={({ min, max }) =>
          onChange(
            withFilter(
              params,
              code,
              min || max
                ? formatNumberRange({
                    min: min ? Number(min) : null,
                    max: max ? Number(max) : null,
                  })
                : '',
            ),
          )
        }
      />
    );
  } else {
    const chosen = new Set(chosenValues(params, code));
    content = (
      <ul className={styles.values}>
        {values.map((value) => (
          <li key={value.code}>
            <label className={styles.option}>
              <input
                type="checkbox"
                checked={chosen.has(value.code)}
                onChange={() => onChange(toggleValue(params, code, value.code))}
              />
              {value.colorHex ? (
                <span
                  className={styles.swatch}
                  style={{ '--swatch': value.colorHex } as CSSProperties}
                  aria-hidden
                />
              ) : null}
              <span className={styles.name}>
                <bdi>
                  {localLabel(value, locale)}
                  {unit ? ` ${unit}` : null}
                </bdi>
              </span>
              <Count value={value.count} />
            </label>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <fieldset className={styles.group}>
      <legend className={styles.title}>{name}</legend>
      {content}
    </fieldset>
  );
}

function Count({ value }: { value: number }) {
  const t = useTranslations('store.filters');
  return (
    <span className={styles.count}>
      <span aria-hidden>{value}</span>
      <span className={styles.hidden}>{t('count', { count: value })}</span>
    </span>
  );
}
