'use client';

import { SearchOutlined } from '@ant-design/icons';
import { Limits, type Locale, StorefrontLimits } from '@storeapp/shared';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { localName } from '@/features/catalog/localized';
import { useSearchSuggestionsQuery } from '@/features/storefront/store-api';
import {
  categoryPath,
  productPath,
  SEARCH_PATH,
  searchPath,
} from '@/features/storefront/store-paths';
import { type Suggestions } from '@/features/storefront/types';
import { getPathname, Link, usePathname, useRouter } from '@/i18n/navigation';
import { Price } from './price';
import styles from './search-box.module.scss';

const DEBOUNCE_MS = 200;

/**
 * Product search with suggestions while typing (ARIA combobox). Without JavaScript it is a
 * plain form that opens the search page.
 */
export function SearchBox() {
  const t = useTranslations('store.search');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const urlText = useSearchParams().get('q') ?? '';
  const shownText = pathname === SEARCH_PATH ? urlText : '';
  const [text, setText] = useState(shownText);
  const [wanted, setWanted] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLFormElement>(null);
  const listId = useId();

  // Another page: show what it searched for, and close the suggestions.
  const [page, setPage] = useState({ pathname, shownText });
  if (page.pathname !== pathname || page.shownText !== shownText) {
    setPage({ pathname, shownText });
    setText(shownText);
    setOpen(false);
  }

  useEffect(() => {
    const timer = setTimeout(() => setWanted(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const skip = !open || wanted.length < StorefrontLimits.SUGGEST_MIN_CHARS;
  const { currentData } = useSearchSuggestionsQuery(wanted, { skip });
  const options = skip || !currentData ? [] : toOptions(currentData, locale);
  const showList = open && options.length > 0;
  const optionId = (i: number) => `${listId}-${i}`;

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') setOpen(false);
    if (!showList) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      // One more position than options: -1 is the text field itself.
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const positions = options.length + 1;
      setActive(((active + 1 + step + positions) % positions) - 1);
    }
    if (event.key === 'Enter' && options[active]) {
      event.preventDefault();
      go(options[active].href);
    }
  };

  return (
    <form
      ref={box}
      role="search"
      action={getPathname({ locale, href: SEARCH_PATH })}
      className={styles.box}
      onSubmit={(event) => {
        event.preventDefault();
        const q = text.trim();
        if (q) go(searchPath(q));
      }}
      onBlur={(event) => {
        if (!box.current?.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <input
        type="search"
        name="q"
        className={styles.input}
        value={text}
        maxLength={Limits.SEARCH_MAX}
        placeholder={t('placeholder')}
        autoComplete="off"
        role="combobox"
        aria-label={t('label')}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? optionId(active) : undefined}
        onChange={(event) => {
          setText(event.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      <button type="submit" className={styles.submit} aria-label={t('submit')}>
        <SearchOutlined />
      </button>
      <div
        id={listId}
        role="listbox"
        aria-label={t('suggestions')}
        hidden={!showList}
        className={styles.list}
      >
        {options.map(({ href, name, price }, i) => (
          <Link
            key={href}
            id={optionId(i)}
            href={href}
            role="option"
            aria-selected={i === active}
            tabIndex={-1}
            className={styles.option}
            // Keeps the focus in the field, so the list is still there for the click.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setOpen(false)}
          >
            <span>{name}</span>
            {price ? <Price {...price} /> : <span className={styles.kind}>{t('category')}</span>}
          </Link>
        ))}
      </div>
    </form>
  );
}

function toOptions({ categories, products }: Suggestions, locale: Locale) {
  return [
    ...categories.map((c) => ({
      href: categoryPath(c.slug),
      name: localName(c, locale),
      price: null,
    })),
    ...products.map((p) => ({
      href: productPath(p.slug),
      name: localName(p, locale),
      price: { min: p.minPrice, max: p.maxPrice },
    })),
  ];
}
