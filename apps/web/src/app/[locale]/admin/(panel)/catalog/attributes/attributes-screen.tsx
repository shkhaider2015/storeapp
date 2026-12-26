'use client';

import { PlusOutlined } from '@ant-design/icons';
import { ATTRIBUTE_TYPE_RULES, type Locale, Permission } from '@storeapp/shared';
import { App, Button, Empty, Popconfirm, Space, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { useErrorText } from '@/components/common/use-error-text';
import { usePermissions } from '@/components/admin/use-permissions';
import {
  type Attribute,
  useAttributesQuery,
  useDeleteAttributeMutation,
} from '@/features/catalog/catalog-api';
import { localName } from '@/features/catalog/localized';
import styles from '../catalog.module.scss';
import { AttributeDrawer } from './attribute-drawer';
import { ValuesDrawer } from './values-drawer';

/** Product attributes; categories decide which products have them. */
export function AttributesScreen() {
  const t = useTranslations('admin.attributes');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const canManage = usePermissions().has(Permission.CATALOG_MANAGE);
  const { data: attributes, isFetching, error } = useAttributesQuery();
  const [deleteAttribute] = useDeleteAttributeMutation();
  const [drawer, setDrawer] = useState<{ attribute: Attribute | null } | null>(null);
  const [valuesOf, setValuesOf] = useState<Attribute | null>(null);

  const remove = async ({ id, version }: Attribute) => {
    try {
      await deleteAttribute({ id, version }).unwrap();
      void message.success(t('deleted'));
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const columns: TableProps<Attribute>['columns'] = [
    { key: 'name', title: t('columns.name'), render: (_, a) => localName(a, locale) },
    { key: 'code', title: t('columns.code'), render: (_, a) => <bdi dir="ltr">{a.code}</bdi> },
    {
      key: 'type',
      title: t('columns.type'),
      render: (_, a) => (
        <>
          {t(`type.${a.type}`)}
          {a.unit ? (
            <>
              {' '}
              <bdi dir="ltr" className={styles.muted}>
                ({a.unit})
              </bdi>
            </>
          ) : null}
        </>
      ),
    },
    {
      key: 'filter',
      title: t('columns.filter'),
      render: (_, a) => t(`filterDisplay.${a.filterDisplay}`),
    },
    { key: 'values', title: t('columns.values'), dataIndex: 'valueCount' },
    { key: 'categories', title: t('columns.categories'), dataIndex: 'categoryCount' },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, a) => (
        <Tag color={a.isActive ? 'success' : undefined}>
          {a.isActive ? t('active') : t('inactive')}
        </Tag>
      ),
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, a) => (
        <Space size={4}>
          {canManage ? (
            <Button size="small" onClick={() => setDrawer({ attribute: a })}>
              {t('actions.edit')}
            </Button>
          ) : null}
          {ATTRIBUTE_TYPE_RULES[a.type].hasValues ? (
            <Button size="small" onClick={() => setValuesOf(a)}>
              {t('actions.values')}
            </Button>
          ) : null}
          {canManage ? (
            <Popconfirm
              title={t('confirmDelete', { name: localName(a, locale) })}
              okText={t('actions.delete')}
              cancelText={t('actions.cancel')}
              okButtonProps={{ danger: true }}
              onConfirm={() => remove(a)}
            >
              <Button size="small" danger>
                {t('actions.delete')}
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          canManage ? (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setDrawer({ attribute: null })}
            >
              {t('actions.create')}
            </Button>
          ) : undefined
        }
      />
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<Attribute>
        rowKey="id"
        columns={columns}
        dataSource={attributes}
        loading={isFetching}
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t('empty')} /> }}
      />
      <AttributeDrawer
        open={drawer !== null}
        attribute={drawer?.attribute ?? null}
        onClose={() => setDrawer(null)}
      />
      <ValuesDrawer attribute={valuesOf} readOnly={!canManage} onClose={() => setValuesOf(null)} />
    </>
  );
}
