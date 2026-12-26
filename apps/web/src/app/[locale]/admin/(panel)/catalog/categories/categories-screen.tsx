'use client';

import { MoreOutlined, PlusOutlined } from '@ant-design/icons';
import { CategoryStatus, type Locale, Permission } from '@storeapp/shared';
import {
  App,
  Button,
  Dropdown,
  Empty,
  type MenuProps,
  Space,
  Spin,
  Table,
  type TableProps,
  Tag,
} from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { ImageThumb } from '@/components/admin/image-thumb';
import { PageHeader } from '@/components/admin/page-header';
import { useErrorText } from '@/components/common/use-error-text';
import { usePermissions } from '@/components/admin/use-permissions';
import {
  type Category,
  useCategoriesQuery,
  useDeleteCategoryMutation,
  useReorderCategoriesMutation,
  useSetCategoryPublishedMutation,
} from '@/features/catalog/catalog-api';
import { siblingOrder, toTree, type TreeNode } from '@/features/catalog/category-tree';
import { localName } from '@/features/catalog/localized';
import styles from '../catalog.module.scss';
import { CategoryAttributesDrawer } from './category-attributes-drawer';
import { CategoryDrawer, type CategoryDrawerTarget } from './category-drawer';
import { MoveCategoryModal } from './move-category-modal';

/** The category tree: create, edit, order, move, publish, and assign attributes. */
export function CategoriesScreen() {
  const t = useTranslations('admin.categories');
  const locale = useLocale() as Locale;
  const { message, modal } = App.useApp();
  const errorText = useErrorText();
  const canManage = usePermissions().has(Permission.CATALOG_MANAGE);
  const { data: categories, isFetching, error } = useCategoriesQuery();
  const [setPublished] = useSetCategoryPublishedMutation();
  const [reorder] = useReorderCategoriesMutation();
  const [remove] = useDeleteCategoryMutation();
  const [drawer, setDrawer] = useState<CategoryDrawerTarget | null>(null);
  const [assigning, setAssigning] = useState<Category | null>(null);
  const [moving, setMoving] = useState<Category | null>(null);
  const tree = useMemo(() => toTree(categories ?? []), [categories]);

  const run = async (action: Promise<unknown>, success?: string) => {
    try {
      await action;
      if (success) void message.success(success);
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const moreMenu = (category: Category): MenuProps => {
    const up = siblingOrder(categories ?? [], category, -1);
    const down = siblingOrder(categories ?? [], category, 1);
    const order = (ids: string[] | null) =>
      ids && void run(reorder({ parentId: category.parentId, ids }).unwrap());
    return {
      items: [
        {
          key: 'addChild',
          label: t('actions.addChild'),
          onClick: () => setDrawer({ parent: category }),
        },
        { key: 'move', label: t('actions.move'), onClick: () => setMoving(category) },
        { key: 'up', label: t('actions.moveUp'), disabled: !up, onClick: () => order(up) },
        { key: 'down', label: t('actions.moveDown'), disabled: !down, onClick: () => order(down) },
        { type: 'divider' },
        {
          key: 'delete',
          label: t('actions.delete'),
          danger: true,
          onClick: () =>
            void modal.confirm({
              title: t('confirmDelete', { name: localName(category, locale) }),
              okText: t('actions.delete'),
              okButtonProps: { danger: true },
              cancelText: t('actions.cancel'),
              onOk: () =>
                run(remove({ id: category.id, version: category.version }).unwrap(), t('deleted')),
            }),
        },
      ],
    };
  };

  const columns: TableProps<TreeNode<Category>>['columns'] = [
    {
      key: 'name',
      title: t('columns.name'),
      render: (_, category) => (
        <span className={styles.nameCell}>
          <ImageThumb image={category.image ?? null} alt="" />
          <span className={styles.name}>
            <span>{localName(category, locale)}</span>
            <bdi dir="ltr" className={styles.muted}>
              {category.slug}
            </bdi>
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, category) => <CategoryTags category={category} />,
    },
    {
      key: 'returns',
      title: t('columns.returns'),
      render: (_, category) => (
        <span className={category.isReturnable === null ? styles.muted : undefined}>
          {t(category.effectiveReturnable ? 'returnable.yes' : 'returnable.no')}
        </span>
      ),
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, category) => {
        const published = category.status === CategoryStatus.PUBLISHED;
        return (
          <Space size={4} wrap>
            {canManage ? (
              <Button size="small" onClick={() => setDrawer({ category })}>
                {t('actions.edit')}
              </Button>
            ) : null}
            <Button size="small" onClick={() => setAssigning(category)}>
              {t('actions.attributes')}
            </Button>
            {canManage ? (
              <>
                <Button
                  size="small"
                  onClick={() =>
                    run(
                      setPublished({
                        id: category.id,
                        version: category.version,
                        published: !published,
                      }).unwrap(),
                      published ? t('unpublished') : t('published'),
                    )
                  }
                >
                  {published ? t('actions.unpublish') : t('actions.publish')}
                </Button>
                <Dropdown menu={moreMenu(category)} trigger={['click']}>
                  <Button
                    size="small"
                    icon={<MoreOutlined />}
                    aria-label={t('actions.more', { name: localName(category, locale) })}
                  />
                </Dropdown>
              </>
            ) : null}
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          canManage ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setDrawer({})}>
              {t('actions.create')}
            </Button>
          ) : undefined
        }
      />
      <ApiErrorAlert error={error} className={styles.alert} />
      {categories ? (
        // Mounted once the tree is there: defaultExpandAllRows only looks at the first data.
        <Table<TreeNode<Category>>
          // New categories open too.
          key={categories.length}
          rowKey="id"
          columns={columns}
          dataSource={tree}
          loading={isFetching}
          pagination={false}
          expandable={{ defaultExpandAllRows: true }}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: <Empty description={t('empty')} /> }}
        />
      ) : error ? null : (
        <Spin />
      )}
      <CategoryDrawer target={drawer} onClose={() => setDrawer(null)} />
      <CategoryAttributesDrawer
        category={assigning}
        readOnly={!canManage}
        onClose={() => setAssigning(null)}
      />
      <MoveCategoryModal
        category={moving}
        categories={categories ?? []}
        onClose={() => setMoving(null)}
      />
    </>
  );
}

function CategoryTags({ category }: { category: Category }) {
  const t = useTranslations('admin.categories');
  const published = category.status === CategoryStatus.PUBLISHED;
  return (
    <Space size={[4, 4]} wrap>
      <Tag color={published ? 'success' : undefined}>{t(`status.${category.status}`)}</Tag>
      {!category.isActive ? <Tag color="warning">{t('tags.inactive')}</Tag> : null}
      {published && category.isActive && !category.visible ? (
        <Tag color="warning">{t('tags.hiddenByParent')}</Tag>
      ) : null}
      {!category.urduComplete ? <Tag color="warning">{t('tags.missingUrdu')}</Tag> : null}
    </Space>
  );
}
