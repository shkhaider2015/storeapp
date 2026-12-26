'use client';

import { PlusOutlined } from '@ant-design/icons';
import { App, Button, Popconfirm, Space, Table, type TableProps, Tag } from 'antd';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { useErrorText } from '@/components/common/use-error-text';
import { type Role, useDeleteRoleMutation, useRolesQuery } from '@/features/roles/roles-api';
import { RoleDrawer } from './role-drawer';
import styles from './roles.module.scss';

/** Roles with their permissions; system roles keep their codes, SUPER_ADMIN is read-only. */
export function RolesScreen() {
  const t = useTranslations('admin.roles');
  const { message } = App.useApp();
  const errorText = useErrorText();
  const { data: roles, isFetching, error } = useRolesQuery();
  const [deleteRole] = useDeleteRoleMutation();
  const [drawer, setDrawer] = useState<{ role: Role | null } | null>(null);

  const remove = async (role: Role) => {
    try {
      await deleteRole({ id: role.id, version: role.version }).unwrap();
      void message.success(t('deleted'));
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const columns: TableProps<Role>['columns'] = [
    {
      key: 'name',
      title: t('columns.name'),
      render: (_, role) => (
        <Space size={4} wrap>
          {role.name}
          {role.isSystem ? <Tag>{t('system')}</Tag> : null}
        </Space>
      ),
    },
    {
      key: 'code',
      title: t('columns.code'),
      render: (_, role) => <bdi dir="ltr">{role.code}</bdi>,
    },
    { key: 'description', title: t('columns.description'), dataIndex: 'description' },
    {
      key: 'permissions',
      title: t('columns.permissions'),
      render: (_, role) => t('permissionCount', { count: role.permissions.length }),
    },
    { key: 'staff', title: t('columns.staff'), dataIndex: 'staffCount' },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, role) => (
        <Space size={4}>
          <Button size="small" onClick={() => setDrawer({ role })}>
            {role.editable ? t('actions.edit') : t('actions.view')}
          </Button>
          {role.deletable ? (
            <Popconfirm
              title={t('confirmDelete', { name: role.name })}
              okText={t('actions.delete')}
              cancelText={t('actions.cancel')}
              okButtonProps={{ danger: true }}
              onConfirm={() => remove(role)}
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
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setDrawer({ role: null })}>
            {t('actions.create')}
          </Button>
        }
      />
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<Role>
        rowKey="id"
        columns={columns}
        dataSource={roles}
        loading={isFetching}
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
      <RoleDrawer
        open={drawer !== null}
        role={drawer?.role ?? null}
        onClose={() => setDrawer(null)}
      />
    </>
  );
}
