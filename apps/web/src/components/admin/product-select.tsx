'use client';

import { Limits, type Locale } from '@storeapp/shared';
import { Select } from 'antd';
import { useLocale } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { localName } from '@/features/catalog/localized';
import { useProductsQuery } from '@/features/catalog/products-api';
import { type FieldControlProps } from './formik-form';

export interface ProductName {
  id: string;
  nameEn: string;
  nameUr: string | null;
}

const SEARCH_DELAY_MS = 300;

/** Chooses products by searching the catalog (`catalog.view`). */
export function ProductSelect({
  control,
  value,
  initial,
  onChange,
}: {
  control: FieldControlProps;
  value: string[];
  /** Names of the products chosen before. */
  initial: readonly ProductName[];
  onChange: (ids: string[]) => void;
}) {
  const locale = useLocale() as Locale;
  const [search, setSearch] = useState('');
  const { data, isFetching } = useProductsQuery({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
    search: search || undefined,
  });
  // Names of what is chosen stay known when the next search no longer finds it.
  const [chosen, setChosen] = useState<readonly ProductName[]>(initial);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const known = new Map([...chosen, ...(data?.items ?? [])].map((p) => [p.id, p]));
  return (
    <Select<string[]>
      {...control}
      mode="multiple"
      value={value}
      loading={isFetching}
      showSearch={{
        filterOption: false,
        onSearch: (text) => {
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setSearch(text.trim()), SEARCH_DELAY_MS);
        },
      }}
      options={[...known.values()].map((p) => ({ value: p.id, label: localName(p, locale) }))}
      onChange={(ids) => {
        setChosen(ids.flatMap((id) => known.get(id) ?? []));
        onChange(ids);
      }}
    />
  );
}
