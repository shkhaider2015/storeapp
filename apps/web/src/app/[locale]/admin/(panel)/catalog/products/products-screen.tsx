'use client';

import { PlusOutlined } from '@ant-design/icons';
import {
  formatDateTime,
  formatNumber,
  Limits,
  type Locale,
  Permission,
  ProductStatus,
  StockLevel,
} from '@storeapp/shared';
import {
  Button,
  Checkbox,
  Empty,
  Input,
  Select,
  Space,
  Table,
  type TableProps,
  TreeSelect,
} from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { ImageThumb } from '@/components/admin/image-thumb';
import { PageHeader } from '@/components/admin/page-header';
import { StockTag } from '@/components/admin/stock-tag';
import { usePermissions } from '@/components/admin/use-permissions';
import { useCategoriesQuery } from '@/features/catalog/catalog-api';
import { categoryOptions } from '@/features/catalog/category-tree';
import { localName } from '@/features/catalog/localized';
import {
  type ProductListQuery,
  type ProductSummary,
  useProductsQuery,
} from '@/features/catalog/products-api';
import { Link } from '@/i18n/navigation';
import styles from '../catalog.module.scss';
import { CreateProductModal } from './create-product-modal';
import { PriceRange, ProductTags } from './product-labels';

/** Product list with filters; editing happens on the product's own page. */
export function ProductsScreen() {
  const t = useTranslations('admin.products');
  const tLevel = useTranslations('admin.stockLevel');
  const locale = useLocale() as Locale;
  const canManage = usePermissions().has(Permission.CATALOG_MANAGE);
  const [query, setQuery] = useState<ProductListQuery>({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
  });
  const { data, isFetching, error } = useProductsQuery(query);
  const { data: categories } = useCategoriesQuery();
  const [creating, setCreating] = useState(false);
  const filter = (patch: Partial<ProductListQuery>) =>
    setQuery((current) => ({ ...current, ...patch, page: 1 }));
  const categoryTree = useMemo(
    () => categoryOptions(categories ?? [], locale),
    [categories, locale],
  );

  const columns: TableProps<ProductSummary>['columns'] = [
    {
      key: 'name',
      title: t('columns.name'),
      render: (_, product) => (
        <span className={styles.nameCell}>
          <ImageThumb image={product.image} alt="" />
          <span className={styles.name}>
            <Link href={`/admin/catalog/products/${product.id}`}>{localName(product, locale)}</Link>
            <bdi dir="ltr" className={styles.muted}>
              {product.slug}
            </bdi>
          </span>
        </span>
      ),
    },
    {
      key: 'category',
      title: t('columns.category'),
      render: (_, product) => localName(product.category, locale),
    },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, product) => <ProductTags product={product} />,
    },
    {
      key: 'price',
      title: t('columns.price'),
      render: (_, product) => <PriceRange min={product.minPrice} max={product.maxPrice} />,
    },
    {
      key: 'variants',
      title: t('columns.variants'),
      align: 'end',
      render: (_, product) => formatNumber(product.variantCount, locale),
    },
    {
      key: 'stock',
      title: t('columns.stock'),
      render: (_, product) => (
        <Space size={8}>
          {formatNumber(product.stock, locale)}
          {product.stockLevel ? <StockTag level={product.stockLevel} /> : null}
        </Space>
      ),
    },
    {
      key: 'updated',
      title: t('columns.updated'),
      render: (_, product) => formatDateTime(product.updatedAt, locale, 'dateTime'),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          canManage ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
              {t('create.open')}
            </Button>
          ) : undefined
        }
      />
      <div className={styles.filters}>
        <Input.Search
          allowClear
          className={styles.search}
          placeholder={t('filters.search')}
          aria-label={t('filters.search')}
          maxLength={Limits.SEARCH_MAX}
          onSearch={(value) => filter({ search: value.trim() || undefined })}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.status')}
          aria-label={t('filters.status')}
          value={query.status}
          onChange={(status) => filter({ status })}
          options={Object.values(ProductStatus).map((status) => ({
            value: status,
            label: t(`status.${status}`),
          }))}
        />
        <TreeSelect<string>
          allowClear
          className={styles.select}
          placeholder={t('filters.category')}
          aria-label={t('filters.category')}
          treeDefaultExpandAll
          showSearch={{ treeNodeFilterProp: 'title' }}
          value={query.categoryId}
          treeData={categoryTree}
          onChange={(categoryId) => filter({ categoryId })}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.stock')}
          aria-label={t('filters.stock')}
          value={query.stock}
          onChange={(stock) => filter({ stock })}
          options={Object.values(StockLevel).map((level) => ({
            value: level,
            label: tLevel(level),
          }))}
        />
        <Checkbox
          className={styles.check}
          checked={query.missingUrdu ?? false}
          onChange={({ target }) => filter({ missingUrdu: target.checked || undefined })}
        >
          {t('filters.missingUrdu')}
        </Checkbox>
      </div>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<ProductSummary>
        rowKey="id"
        columns={columns}
        dataSource={data?.items}
        loading={isFetching}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t('empty')} /> }}
        pagination={{
          current: query.page,
          pageSize: query.pageSize,
          total: data?.meta.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, Limits.PAGE_SIZE_DEFAULT, 50, Limits.PAGE_SIZE_MAX],
          onChange: (page, pageSize) => setQuery((current) => ({ ...current, page, pageSize })),
        }}
      />
      {creating ? (
        <CreateProductModal categories={categories ?? []} onClose={() => setCreating(false)} />
      ) : null}
    </>
  );
}
