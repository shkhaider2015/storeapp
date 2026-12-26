'use client';

import { PlusOutlined } from '@ant-design/icons';
import { Limits, type Locale, formatDateTime, StaffUserStatus } from '@storeapp/shared';
import { App, Button, Input, Popconfirm, Select, Space, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { PageHeader } from '@/components/admin/page-header';
import { useErrorText } from '@/components/common/use-error-text';
import { useMeQuery } from '@/features/auth/auth-api';
import { useRolesQuery } from '@/features/roles/roles-api';
import {
  type StaffListQuery,
  type StaffUser,
  useDeactivateStaffMutation,
  useReactivateStaffMutation,
  useSendAccessLinkMutation,
  useStaffListQuery,
} from '@/features/staff/staff-api';
import styles from './staff-screen.module.scss';
import { StaffDrawer } from './staff-drawer';
import { STAFF_STATUS_COLOR, staffStatusActions } from './staff-status';

/** Staff list with filters, invite, edit, deactivate/reactivate and access links. */
export function StaffScreen() {
  const t = useTranslations('admin.staff');
  const tStatus = useTranslations('admin.staff.status');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const { data: me } = useMeQuery();
  const [query, setQuery] = useState<StaffListQuery>({
    page: 1,
    pageSize: Limits.PAGE_SIZE_DEFAULT,
  });
  const { data, isFetching, error } = useStaffListQuery(query);
  const { data: roles = [] } = useRolesQuery();
  const [drawer, setDrawer] = useState<{ staff: StaffUser | null } | null>(null);
  const [deactivate] = useDeactivateStaffMutation();
  const [reactivate] = useReactivateStaffMutation();
  const [sendAccessLink] = useSendAccessLinkMutation();

  const filter = (patch: Partial<StaffListQuery>) =>
    setQuery((current) => ({ ...current, ...patch, page: 1 }));

  const run = async (action: Promise<unknown>, success: string) => {
    try {
      await action;
      void message.success(success);
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const columns: TableProps<StaffUser>['columns'] = [
    {
      key: 'name',
      title: t('columns.name'),
      render: (_, user) => (
        <div>
          <div>{user.fullName}</div>
          <bdi dir="ltr" className={styles.email}>
            {user.email}
          </bdi>
        </div>
      ),
    },
    {
      key: 'roles',
      title: t('columns.roles'),
      render: (_, user) => (
        <Space size={[4, 4]} wrap>
          {user.roles.map((role) => (
            <Tag key={role.id}>{role.name}</Tag>
          ))}
        </Space>
      ),
    },
    {
      key: 'status',
      title: t('columns.status'),
      render: (_, user) => (
        <Tag color={STAFF_STATUS_COLOR[user.status]}>{tStatus(user.status)}</Tag>
      ),
    },
    {
      key: 'lastLogin',
      title: t('columns.lastLogin'),
      render: (_, user) =>
        user.lastLoginAt ? formatDateTime(user.lastLoginAt, locale, 'dateTime') : t('never'),
    },
    {
      key: 'actions',
      title: t('columns.actions'),
      render: (_, user) => {
        const self = user.id === me?.id;
        const actions = staffStatusActions(user.status);
        return (
          <Space size={4} wrap>
            <Button size="small" onClick={() => setDrawer({ staff: user })}>
              {t('actions.edit')}
            </Button>
            {actions.includes('deactivate') && !self ? (
              <Popconfirm
                title={t('confirmDeactivate.title', { name: user.fullName })}
                description={t('confirmDeactivate.description')}
                okText={t('actions.deactivate')}
                cancelText={t('actions.cancel')}
                okButtonProps={{ danger: true }}
                onConfirm={() => run(deactivate(user.id).unwrap(), t('deactivated'))}
              >
                <Button size="small" danger>
                  {t('actions.deactivate')}
                </Button>
              </Popconfirm>
            ) : null}
            {actions.includes('reactivate') ? (
              <Button
                size="small"
                onClick={() => run(reactivate(user.id).unwrap(), t('reactivated'))}
              >
                {t('actions.reactivate')}
              </Button>
            ) : null}
            {user.status !== StaffUserStatus.DEACTIVATED && !self ? (
              <Button
                size="small"
                type="link"
                onClick={() => run(sendAccessLink(user.id).unwrap(), t('linkSent'))}
              >
                {user.status === StaffUserStatus.INVITED
                  ? t('actions.resendInvite')
                  : t('actions.sendReset')}
              </Button>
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
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setDrawer({ staff: null })}>
            {t('actions.invite')}
          </Button>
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
          options={Object.values(StaffUserStatus).map((status) => ({
            value: status,
            label: tStatus(status),
          }))}
        />
        <Select
          allowClear
          className={styles.select}
          placeholder={t('filters.role')}
          aria-label={t('filters.role')}
          value={query.roleId}
          onChange={(roleId) => filter({ roleId })}
          options={roles.map((role) => ({ value: role.id, label: role.name }))}
        />
      </div>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<StaffUser>
        rowKey="id"
        columns={columns}
        dataSource={data?.items}
        loading={isFetching}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: query.page,
          pageSize: query.pageSize,
          total: data?.meta.total ?? 0,
          showSizeChanger: true,
          pageSizeOptions: [10, Limits.PAGE_SIZE_DEFAULT, 50, Limits.PAGE_SIZE_MAX],
          onChange: (page, pageSize) => setQuery((current) => ({ ...current, page, pageSize })),
        }}
      />
      <StaffDrawer
        open={drawer !== null}
        staff={drawer?.staff ?? null}
        roles={roles}
        selfId={me?.id}
        onClose={() => setDrawer(null)}
      />
    </>
  );
}
