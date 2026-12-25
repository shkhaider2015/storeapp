'use client';

import { type Permission, PermissionGroup } from '@storeapp/shared';
import { Alert, App, Button, Checkbox, Drawer, Input, Space, Spin, Tag, Tooltip } from 'antd';
import { type FormikProps, useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import {
  type PermissionInfo,
  type Role,
  useCreateRoleMutation,
  usePermissionsQuery,
  useUpdateRoleMutation,
} from '@/features/roles/roles-api';
import { type RoleFormValues, roleSchema } from '@/forms/role';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from './roles.module.scss';

const FIELDS = ['code', 'name', 'description', 'permissions'] as const;

/** Create (role = null), edit, or view (SUPER_ADMIN) a role. */
export function RoleDrawer({
  open,
  role,
  onClose,
}: {
  open: boolean;
  role: Role | null;
  onClose: () => void;
}) {
  const t = useTranslations('admin.roles.form');
  const title = !role ? t('createTitle') : role.editable ? t('editTitle') : t('viewTitle');
  return (
    <Drawer open={open} onClose={onClose} destroyOnHidden size={640} title={title}>
      {open ? <RoleForm role={role} onDone={onClose} /> : null}
    </Drawer>
  );
}

function RoleForm({ role, onDone }: { role: Role | null; onDone: () => void }) {
  const t = useTranslations('admin.roles.form');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const { data: catalogue, isLoading } = usePermissionsQuery();
  const [create, createState] = useCreateRoleMutation();
  const [update, updateState] = useUpdateRoleMutation();
  const error = role ? updateState.error : createState.error;
  const readOnly = Boolean(role && !role.editable);
  const schema = useMemo(() => roleSchema(tv, { create: !role }), [tv, role]);

  const formik = useFormik<RoleFormValues>({
    initialValues: {
      code: role?.code ?? '',
      name: role?.name ?? '',
      description: role?.description ?? '',
      permissions: role?.permissions ?? [],
    },
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const values = schema.cast(raw);
      const permissions = values.permissions as Permission[];
      const request = role
        ? update({
            id: role.id,
            version: role.version,
            name: values.name,
            description: values.description ?? null,
            permissions,
          })
        : create({
            code: values.code ?? '',
            name: values.name,
            description: values.description ?? null,
            permissions,
          });
      try {
        await request.unwrap();
        void message.success(role ? t('saved') : t('created'));
        onDone();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<RoleFormValues>(err, tv, FIELDS);
        if (mapped) {
          helpers.setErrors(mapped.errors);
          helpers.setTouched(mapped.touched, false);
        }
      }
    },
  });

  return (
    <FormikForm formik={formik}>
      <ApiErrorAlert error={error} className={styles.alert} />
      {readOnly ? (
        <Alert type="info" showIcon title={t('readOnly')} className={styles.alert} />
      ) : null}
      <FormField
        formik={formik}
        name="code"
        label={t('code')}
        extra={role ? t('codeFixed') : t('codeHint')}
        required={!role}
      >
        {(control) => (
          <Input
            {...control}
            {...formik.getFieldProps('code')}
            onChange={(event) =>
              void formik.setFieldValue('code', event.target.value.toUpperCase())
            }
            dir="ltr"
            disabled={Boolean(role)}
            autoComplete="off"
          />
        )}
      </FormField>
      <FormField formik={formik} name="name" label={t('name')} required>
        {(control) => (
          <Input
            {...control}
            {...formik.getFieldProps('name')}
            disabled={readOnly}
            autoComplete="off"
          />
        )}
      </FormField>
      <FormField formik={formik} name="description" label={t('description')}>
        {(control) => (
          <Input.TextArea
            {...control}
            {...formik.getFieldProps('description')}
            value={formik.values.description ?? ''}
            disabled={readOnly}
            autoSize={{ minRows: 2, maxRows: 5 }}
          />
        )}
      </FormField>
      <fieldset className={styles.permissions} disabled={readOnly}>
        <legend className={styles.legend}>{t('permissions')}</legend>
        {isLoading || !catalogue ? (
          <Spin />
        ) : (
          <PermissionGroups formik={formik} catalogue={catalogue} readOnly={readOnly} />
        )}
      </fieldset>
      {readOnly ? (
        <Button onClick={onDone}>{t('close')}</Button>
      ) : (
        <Space>
          <Button type="primary" htmlType="submit" loading={formik.isSubmitting}>
            {role ? t('save') : t('create')}
          </Button>
          <Button onClick={onDone}>{t('cancel')}</Button>
        </Space>
      )}
    </FormikForm>
  );
}

function PermissionGroups({
  formik,
  catalogue,
  readOnly,
}: {
  formik: FormikProps<RoleFormValues>;
  catalogue: PermissionInfo[];
  readOnly: boolean;
}) {
  const t = useTranslations('admin.roles.form');
  const tGroup = useTranslations('permissions.groups');
  const tCode = useTranslations('permissions.codes');
  const selected = new Set(formik.values.permissions);

  const setSelected = (next: Set<string>) =>
    void formik.setFieldValue(
      'permissions',
      catalogue.map((p) => p.code).filter((code) => next.has(code)),
    );

  return (
    <div className={styles.groups}>
      {Object.values(PermissionGroup).map((group) => {
        const items = catalogue.filter((p) => p.group === group);
        if (!items.length) return null;
        const grantable = items.filter((p) => !p.superAdminOnly);
        const checked = grantable.filter((p) => selected.has(p.code)).length;
        return (
          <section key={group} className={styles.group} aria-labelledby={`group-${group}`}>
            <Checkbox
              id={`group-${group}`}
              className={styles.groupTitle}
              disabled={readOnly || grantable.length === 0}
              checked={grantable.length > 0 && checked === grantable.length}
              indeterminate={checked > 0 && checked < grantable.length}
              onChange={(event) => {
                const next = new Set(selected);
                for (const p of grantable) {
                  if (event.target.checked) next.add(p.code);
                  else next.delete(p.code);
                }
                setSelected(next);
              }}
            >
              {tGroup(group)}
            </Checkbox>
            <div className={styles.items}>
              {items.map((p) => {
                const box = (
                  <Checkbox
                    key={p.code}
                    disabled={readOnly || p.superAdminOnly}
                    checked={selected.has(p.code)}
                    onChange={(event) => {
                      const next = new Set(selected);
                      if (event.target.checked) next.add(p.code);
                      else next.delete(p.code);
                      setSelected(next);
                    }}
                  >
                    {tCode(p.code)}
                    {p.superAdminOnly ? (
                      <Tag className={styles.saTag}>{t('superAdminOnly')}</Tag>
                    ) : null}
                  </Checkbox>
                );
                return p.superAdminOnly && !readOnly ? (
                  <Tooltip key={p.code} title={t('superAdminOnlyHint')}>
                    <span>{box}</span>
                  </Tooltip>
                ) : (
                  box
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
