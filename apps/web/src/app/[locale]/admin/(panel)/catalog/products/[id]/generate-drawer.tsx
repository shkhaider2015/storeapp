'use client';

import {
  type AxisSelection,
  combinationCount,
  formatNumber,
  type Locale,
  ProductLimits,
} from '@storeapp/shared';
import { skipToken } from '@reduxjs/toolkit/query';
import { Alert, Button, Drawer, Form, Select, Skeleton, Space } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { type AssignedAttribute, useAttributeValuesQuery } from '@/features/catalog/catalog-api';
import { combinationLabel } from '@/features/catalog/product-form';
import { localName } from '@/features/catalog/localized';
import { type Product, usePreviewVariantsQuery } from '@/features/catalog/products-api';
import styles from '../../catalog.module.scss';
import { CombinationsForm } from './combinations-form';

interface GenerateProps {
  product: Product;
  canSetStock: boolean;
  onClose: () => void;
}

/** Choose values, look at the combinations they make, then create the wanted ones. */
export function GenerateDrawer({ open, ...props }: GenerateProps & { open: boolean }) {
  const t = useTranslations('admin.products.variants.generate');
  return (
    <Drawer open={open} onClose={props.onClose} destroyOnHidden size={1120} title={t('title')}>
      {open ? <Generate {...props} /> : null}
    </Drawer>
  );
}

function Generate({ product, canSetStock, onClose }: GenerateProps) {
  const t = useTranslations('admin.products.variants.generate');
  const locale = useLocale() as Locale;
  const { axes } = product;
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  // A product without choices has one combination: itself. There is nothing to choose.
  const [requested, setRequested] = useState<AxisSelection[] | null>(axes.length ? null : []);
  const selections = axes.map(({ id }) => ({ attributeId: id, valueIds: chosen[id] ?? [] }));
  const count = combinationCount(selections);
  const tooMany = count > ProductLimits.VARIANTS_MAX;
  const { currentData, isFetching, error } = usePreviewVariantsQuery(
    requested ? { id: product.id, selections: requested } : skipToken,
    { refetchOnMountOrArgChange: true },
  );

  return (
    <>
      {axes.length ? (
        <>
          <p>{t('hint')}</p>
          <Form layout="vertical" component={false}>
            {axes.map((axis) => (
              <AxisValues
                key={axis.id}
                axis={axis}
                value={chosen[axis.id] ?? []}
                onChange={(ids) => {
                  setChosen((current) => ({ ...current, [axis.id]: ids }));
                  // The list below no longer matches.
                  setRequested(null);
                }}
              />
            ))}
          </Form>
          {tooMany ? (
            <Alert
              className={styles.alert}
              type="warning"
              showIcon
              title={t('tooMany', {
                count: formatNumber(count, locale),
                max: ProductLimits.VARIANTS_MAX,
              })}
            />
          ) : null}
          <Button
            disabled={count === 0 || tooMany}
            loading={isFetching}
            onClick={() => setRequested(selections)}
          >
            {t('preview')}
          </Button>
        </>
      ) : null}
      <ApiErrorAlert error={error} className={styles.alert} />
      {currentData ? (
        <CombinationsForm
          productId={product.id}
          preview={currentData}
          labels={currentData.map((c) => combinationLabel(c.values, axes, locale))}
          canSetStock={canSetStock}
          onClose={onClose}
        />
      ) : requested && !error ? (
        <Skeleton active />
      ) : null}
    </>
  );
}

function AxisValues({
  axis,
  value,
  onChange,
}: {
  axis: AssignedAttribute;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const t = useTranslations('admin.products.variants.generate');
  const locale = useLocale() as Locale;
  const { data: values = [], isLoading } = useAttributeValuesQuery(axis.id);
  const active = values.filter((v) => v.isActive);
  const id = `axis-${axis.id}`;
  const name = localName(axis, locale);
  return (
    <Form.Item label={name} htmlFor={id}>
      <Space.Compact block>
        <Select<string[]>
          id={id}
          mode="multiple"
          loading={isLoading}
          showSearch={{ optionFilterProp: 'label' }}
          value={value}
          // In the order of the attribute, not of clicking: that is how the table reads.
          onChange={(ids) => onChange(active.filter((v) => ids.includes(v.id)).map((v) => v.id))}
          options={active.map((v) => ({
            value: v.id,
            label: combinationLabel([{ ...v, attributeId: axis.id }], [axis], locale),
          }))}
        />
        <Button
          aria-label={t('allOf', { name })}
          disabled={value.length === active.length}
          onClick={() => onChange(active.map((v) => v.id))}
        >
          {t('all')}
        </Button>
      </Space.Compact>
    </Form.Item>
  );
}
