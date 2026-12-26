'use client';

import { ArrowLeftOutlined } from '@ant-design/icons';
import {
  ActorType,
  AttributeRole,
  availableTransitions,
  isProductDeletable,
  type Locale,
  Permission,
  productMachine,
  type ProductStatus,
} from '@storeapp/shared';
import { App, Button, Popconfirm, Skeleton, Space, Tabs } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { useErrorText } from '@/components/common/use-error-text';
import { usePermissions } from '@/components/admin/use-permissions';
import {
  type CategoryAttributes,
  useCategoriesQuery,
  useCategoryAttributesQuery,
} from '@/features/catalog/catalog-api';
import { localName } from '@/features/catalog/localized';
import { effectiveAttributes } from '@/features/catalog/product-form';
import {
  type Product,
  type ProductAction,
  useChangeProductStatusMutation,
  useDeleteProductMutation,
  useProductQuery,
} from '@/features/catalog/products-api';
import { Link, useRouter } from '@/i18n/navigation';
import styles from '../../catalog.module.scss';
import { ProductTags } from '../product-labels';
import { DetailsForm } from './details-form';
import { GalleryForm } from './gallery-form';
import { ProductIssues, type ProductTab } from './product-issues';
import { SpecificationsForm } from './specifications-form';
import { VariantsTab } from './variants-tab';

const LIST = '/admin/catalog/products';

/** Events of `productMachine`, as the API names them. */
const ACTIONS = {
  PUBLISH: 'publish',
  UNPUBLISH: 'unpublish',
  ARCHIVE: 'archive',
  RESTORE: 'restore',
} as const satisfies Record<string, ProductAction>;
type ProductEvent = keyof typeof ACTIONS;

/** One product: details, specifications, variants and images, each saved on its own. */
export function ProductEditor({ id }: { id: string }) {
  const { data: product, error } = useProductQuery(id, { refetchOnMountOrArgChange: true });
  const { currentData: assignments, error: attributesError } = useCategoryAttributesQuery(
    product?.primaryCategoryId ?? '',
    { skip: !product },
  );
  if (error ?? attributesError) return <ApiErrorAlert error={error ?? attributesError} />;
  if (!product || !assignments) return <Skeleton active />;
  return <Editor product={product} assignments={assignments} />;
}

function Editor({ product, assignments }: { product: Product; assignments: CategoryAttributes }) {
  const t = useTranslations('admin.products.editor');
  const locale = useLocale() as Locale;
  const readOnly = !usePermissions().has(Permission.CATALOG_MANAGE);
  const { data: categories = [] } = useCategoriesQuery();
  const [tab, setTab] = useState<ProductTab>('details');
  const specifications = useMemo(
    () => effectiveAttributes(assignments, AttributeRole.SPECIFICATION),
    [assignments],
  );
  const choices = useMemo(
    () => effectiveAttributes(assignments, AttributeRole.VARIANT),
    [assignments],
  );

  return (
    <>
      <Link href={LIST} className={styles.backLink}>
        <Space size={4}>
          <ArrowLeftOutlined className="sa-mirror" aria-hidden />
          {t('back')}
        </Space>
      </Link>
      <PageHeader
        title={localName(product, locale)}
        description={<ProductTags product={product} />}
        actions={readOnly ? undefined : <ProductActions product={product} />}
      />
      <ProductIssues
        product={product}
        attributes={[...specifications, ...choices].map((a) => a.attribute)}
        onOpen={setTab}
      />
      <Tabs
        activeKey={tab}
        onChange={(key) => setTab(key as ProductTab)}
        items={[
          {
            key: 'details',
            label: t('tabs.details'),
            children: <DetailsForm product={product} categories={categories} readOnly={readOnly} />,
          },
          {
            key: 'specifications',
            label: t('tabs.specifications'),
            children: (
              <SpecificationsForm
                key={product.primaryCategoryId}
                product={product}
                attributes={specifications}
                readOnly={readOnly}
              />
            ),
          },
          {
            key: 'variants',
            label: t('tabs.variants'),
            children: <VariantsTab product={product} choices={choices} readOnly={readOnly} />,
          },
          {
            key: 'images',
            label: t('tabs.images'),
            children: (
              <GalleryForm
                // Starts again when the saved gallery changes.
                key={product.images.map((image) => image.id).join()}
                product={product}
                readOnly={readOnly}
              />
            ),
          },
        ]}
      />
    </>
  );
}

function ProductActions({ product }: { product: Product }) {
  const t = useTranslations('admin.products.editor');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { message } = App.useApp();
  const errorText = useErrorText();
  const [change, { isLoading }] = useChangeProductStatusMutation();
  const [remove, removal] = useDeleteProductMutation();
  const { id, version, status } = product;
  const name = localName(product, locale);
  const events = availableTransitions(productMachine, status, ActorType.STAFF).map(
    (transition) => transition.event as ProductEvent,
  );

  const run = async (event: ProductEvent) => {
    try {
      await change({ id, version, action: ACTIONS[event] }).unwrap();
      void message.success(t(`done.${event}`));
    } catch (err) {
      void message.error(errorText(err));
    }
  };
  const destroy = async () => {
    try {
      await remove({ id, version }).unwrap();
      void message.success(t('deleted'));
      router.push(LIST);
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  return (
    <Space wrap>
      {events.map((event) =>
        event === 'ARCHIVE' ? (
          <Popconfirm
            key={event}
            title={t('confirmArchive', { name })}
            okText={t('events.ARCHIVE')}
            cancelText={t('cancel')}
            onConfirm={() => run(event)}
          >
            <Button loading={isLoading}>{t('events.ARCHIVE')}</Button>
          </Popconfirm>
        ) : (
          <Button
            key={event}
            type={event === 'PUBLISH' ? 'primary' : 'default'}
            loading={isLoading}
            disabled={event === 'PUBLISH' && product.issues.length > 0}
            onClick={() => void run(event)}
          >
            {t(`events.${event}`)}
          </Button>
        ),
      )}
      {isProductDeletable(status as ProductStatus) ? (
        <Popconfirm
          title={t('confirmDelete', { name })}
          okText={t('delete')}
          cancelText={t('cancel')}
          okButtonProps={{ danger: true }}
          onConfirm={destroy}
        >
          <Button danger loading={removal.isLoading}>
            {t('delete')}
          </Button>
        </Popconfirm>
      ) : null}
    </Space>
  );
}
