'use client';

import {
  ActorType,
  availableTransitions,
  formatMoney,
  formatNumber,
  type Locale,
  StockLevel,
  variantMachine,
  VariantStatus,
} from '@storeapp/shared';
import { App, Button, Empty, Popconfirm, Space, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { ImageThumb } from '@/components/admin/image-thumb';
import { StockTag } from '@/components/admin/stock-tag';
import { useErrorText } from '@/components/common/use-error-text';
import { combinationLabel } from '@/features/catalog/product-form';
import {
  type Product,
  type ProductVariant,
  useDeleteVariantMutation,
  useUpdateVariantMutation,
  useUpdateVariantsMutation,
} from '@/features/catalog/products-api';
import { AdjustStockModal } from '../../../inventory/adjust-stock-modal';
import styles from '../../catalog.module.scss';
import { BulkEditModal } from './bulk-edit-modal';
import { VariantDrawer } from './variant-drawer';
import { VariantImagesModal } from './variant-images-modal';

type VariantEvent = 'ENABLE' | 'DISABLE';
type Dialog = 'edit' | 'images' | 'stock';

const eventsOf = (status: VariantStatus) =>
  availableTransitions(variantMachine, status, ActorType.STAFF);

/** The product's variants: edit, enable, disable, delete, stock and images. */
export function VariantsTable({
  product,
  readOnly,
  canAdjust,
  addButton,
}: {
  product: Product;
  readOnly: boolean;
  canAdjust: boolean;
  addButton: ReactNode;
}) {
  const t = useTranslations('admin.products.variants');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const [update] = useUpdateVariantMutation();
  const [updateMany, bulk] = useUpdateVariantsMutation();
  const [remove] = useDeleteVariantMutation();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkEditing, setBulkEditing] = useState(false);
  const [dialog, setDialog] = useState<{ kind: Dialog; variantId: string } | null>(null);
  const { id, variants } = product;
  const selected = variants.filter((v) => selectedIds.includes(v.id));
  const images = new Map(product.images.map((image) => [image.id, image]));
  // The latest version of the variant, also after a change in another dialog.
  const subject = (kind: Dialog) =>
    dialog?.kind === kind ? (variants.find((v) => v.id === dialog.variantId) ?? null) : null;
  const stockSubject = subject('stock');
  const nameOf = (variant: ProductVariant) =>
    combinationLabel(variant.values, product.axes, locale) || t('single');

  const run = async (action: Promise<unknown>, success: string) => {
    try {
      await action;
      void message.success(success);
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const columns: TableProps<ProductVariant>['columns'] = [
    {
      key: 'options',
      title: t('options'),
      render: (_, variant) => {
        const color = variant.values.find((v) => v.colorHex)?.colorHex;
        return (
          <span className={styles.nameCell}>
            <ImageThumb image={images.get(variant.imageIds[0] ?? '') ?? null} alt="" />
            {color ? (
              <span className={styles.swatch} style={{ background: color }} aria-hidden />
            ) : null}
            {nameOf(variant)}
          </span>
        );
      },
    },
    { key: 'sku', title: t('sku'), render: (_, variant) => <bdi dir="ltr">{variant.sku}</bdi> },
    {
      key: 'price',
      title: t('price'),
      render: (_, variant) => (
        <Space size={8}>
          <bdi>{formatMoney(variant.price, locale)}</bdi>
          {variant.compareAtPrice !== null ? (
            <del className={styles.oldPrice}>
              <bdi>{formatMoney(variant.compareAtPrice, locale)}</bdi>
            </del>
          ) : null}
        </Space>
      ),
    },
    {
      key: 'stock',
      title: t('stock'),
      render: (_, variant) =>
        variant.stock > 0 ? (
          formatNumber(variant.stock, locale)
        ) : (
          <StockTag level={StockLevel.OUT} />
        ),
    },
    {
      key: 'status',
      title: t('status'),
      render: (_, variant) => (
        <Tag color={variant.status === VariantStatus.ACTIVE ? 'success' : undefined}>
          {t(`statuses.${variant.status}`)}
        </Tag>
      ),
    },
    {
      key: 'actions',
      title: t('actions'),
      render: (_, variant) => {
        const name = nameOf(variant);
        const { version } = variant;
        const open = (kind: Dialog) => () => setDialog({ kind, variantId: variant.id });
        return (
          <Space size={4} wrap>
            {readOnly ? null : (
              <>
                <Button size="small" aria-label={t('editLabel', { name })} onClick={open('edit')}>
                  {t('edit')}
                </Button>
                <Button
                  size="small"
                  aria-label={t('imagesLabel', { name })}
                  onClick={open('images')}
                >
                  {t('images')}
                </Button>
              </>
            )}
            {canAdjust ? (
              <Button size="small" aria-label={t('adjustLabel', { name })} onClick={open('stock')}>
                {t('adjust')}
              </Button>
            ) : null}
            {readOnly ? null : (
              <>
                {eventsOf(variant.status).map(({ event, to }) => {
                  const action = t(`events.${event as VariantEvent}`);
                  return (
                    <Button
                      key={event}
                      size="small"
                      aria-label={t('statusLabel', { action, name })}
                      onClick={() =>
                        void run(
                          update({ id, variantId: variant.id, version, status: to }).unwrap(),
                          t('saved'),
                        )
                      }
                    >
                      {action}
                    </Button>
                  );
                })}
                <Popconfirm
                  title={t('confirmDelete', { name })}
                  okText={t('delete')}
                  cancelText={t('cancel')}
                  okButtonProps={{ danger: true }}
                  onConfirm={() =>
                    run(remove({ id, variantId: variant.id, version }).unwrap(), t('deleted'))
                  }
                >
                  <Button size="small" danger aria-label={t('deleteLabel', { name })}>
                    {t('delete')}
                  </Button>
                </Popconfirm>
              </>
            )}
          </Space>
        );
      },
    },
  ];

  const setStatus = (status: VariantStatus) => {
    const changing = selected.filter((v) => v.status !== status);
    void run(
      updateMany({
        id,
        status,
        variants: changing.map((v) => ({ id: v.id, version: v.version })),
      }).unwrap(),
      t('bulk.saved', { count: changing.length }),
    );
  };

  return (
    <>
      <div className={styles.toolbar}>
        {addButton}
        {selected.length ? (
          <>
            <span role="status">{t('selected', { count: selected.length })}</span>
            <Button onClick={() => setBulkEditing(true)}>{t('bulkEdit')}</Button>
            <Button
              loading={bulk.isLoading}
              disabled={selected.every((v) => v.status === VariantStatus.ACTIVE)}
              onClick={() => setStatus(VariantStatus.ACTIVE)}
            >
              {t('events.ENABLE')}
            </Button>
            <Button
              loading={bulk.isLoading}
              disabled={selected.every((v) => v.status === VariantStatus.DISABLED)}
              onClick={() => setStatus(VariantStatus.DISABLED)}
            >
              {t('events.DISABLE')}
            </Button>
          </>
        ) : null}
      </div>
      <Table<ProductVariant>
        rowKey="id"
        columns={columns}
        dataSource={variants}
        pagination={false}
        scroll={{ x: 'max-content' }}
        rowSelection={
          readOnly
            ? undefined
            : {
                selectedRowKeys: selected.map((v) => v.id),
                onChange: (keys) => setSelectedIds(keys as string[]),
                getTitleCheckboxProps: () => ({ 'aria-label': t('selectAll') }),
                getCheckboxProps: (variant) => ({
                  'aria-label': t('select', { name: nameOf(variant) }),
                }),
              }
        }
        locale={{ emptyText: <Empty description={t('empty')} /> }}
      />
      <VariantDrawer product={product} variant={subject('edit')} onClose={() => setDialog(null)} />
      <VariantImagesModal
        product={product}
        variant={subject('images')}
        onClose={() => setDialog(null)}
      />
      <AdjustStockModal
        variant={
          stockSubject && {
            variantId: stockSubject.id,
            sku: stockSubject.sku,
            stock: stockSubject.stock,
          }
        }
        onClose={() => setDialog(null)}
      />
      {bulkEditing ? (
        <BulkEditModal productId={id} variants={selected} onClose={() => setBulkEditing(false)} />
      ) : null}
    </>
  );
}
