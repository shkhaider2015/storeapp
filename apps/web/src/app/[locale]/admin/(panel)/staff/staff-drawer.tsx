'use client';

import { ErrorCode, type Locale, LOCALES } from '@storeapp/shared';
import { Alert, App, Button, Drawer, Input, Select, Space } from 'antd';
import { useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { type Role } from '@/features/roles/roles-api';
import {
  type StaffUser,
  useInviteStaffMutation,
  useUpdateStaffMutation,
} from '@/features/staff/staff-api';
import { serverFieldErrors } from '@/forms/server-errors';
import { type StaffFormValues, staffSchema } from '@/forms/staff';
import { isApiError } from '@/lib/api/api-error';
import styles from './staff-screen.module.scss';

const FIELDS = ['fullName', 'email', 'phoneE164', 'preferredLocale', 'roleIds'] as const;

/** Invite (staff = null) or edit a staff user. */
export function StaffDrawer({
  open,
  staff,
  roles,
  selfId,
  onClose,
}: {
  open: boolean;
  staff: StaffUser | null;
  roles: Role[];
  selfId?: string;
  onClose: () => void;
}) {
  const t = useTranslations('admin.staff');
  return (
    <Drawer
      open={open}
      onClose={onClose}
      destroyOnHidden
      size={480}
      title={staff ? t('form.editTitle') : t('form.inviteTitle')}
    >
      {open ? (
        <StaffForm staff={staff} roles={roles} self={staff?.id === selfId} onDone={onClose} />
      ) : null}
    </Drawer>
  );
}

function StaffForm({
  staff,
  roles,
  self,
  onDone,
}: {
  staff: StaffUser | null;
  roles: Role[];
  self: boolean;
  onDone: () => void;
}) {
  const t = useTranslations('admin.staff.form');
  const tLocale = useTranslations('common.locale.name');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [invite, inviteState] = useInviteStaffMutation();
  const [update, updateState] = useUpdateStaffMutation();
  const error = staff ? updateState.error : inviteState.error;
  const schema = useMemo(() => staffSchema(tv, { invite: !staff }), [tv, staff]);

  const formik = useFormik<StaffFormValues>({
    initialValues: {
      fullName: staff?.fullName ?? '',
      email: staff?.email ?? '',
      phoneE164: staff?.phoneE164 ?? '',
      preferredLocale: staff?.preferredLocale ?? 'en',
      roleIds: staff?.roles.map((role) => role.id) ?? [],
    },
    validationSchema: schema,
    onSubmit: async (raw, helpers) => {
      const values = schema.cast(raw);
      const common = {
        fullName: values.fullName,
        phoneE164: values.phoneE164 || null,
        preferredLocale: values.preferredLocale,
      };
      const request = staff
        ? update({
            id: staff.id,
            version: staff.version,
            ...common,
            // Your own roles can't be changed by you (SELF_ACTION_FORBIDDEN).
            ...(self ? {} : { roleIds: values.roleIds }),
          })
        : invite({ ...common, email: values.email ?? '', roleIds: values.roleIds });
      try {
        await request.unwrap();
        void message.success(staff ? t('saved') : t('invited'));
        onDone();
      } catch (err) {
        if (!isApiError(err)) return;
        const mapped = serverFieldErrors<StaffFormValues>(err, tv, FIELDS);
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
      {isApiError(error) && error.code === ErrorCode.VERSION_CONFLICT ? (
        <Alert type="info" showIcon title={t('reloadHint')} className={styles.alert} />
      ) : null}
      <FormField formik={formik} name="fullName" label={t('fullName')} required>
        {(control) => (
          <Input {...control} {...formik.getFieldProps('fullName')} autoComplete="off" />
        )}
      </FormField>
      <FormField
        formik={formik}
        name="email"
        label={t('email')}
        required={!staff}
        extra={staff ? t('emailFixed') : undefined}
      >
        {(control) => (
          <Input
            {...control}
            {...formik.getFieldProps('email')}
            type="email"
            dir="ltr"
            disabled={Boolean(staff)}
            autoComplete="off"
          />
        )}
      </FormField>
      <FormField formik={formik} name="phoneE164" label={t('phone')} extra={t('phoneHint')}>
        {(control) => (
          <Input
            {...control}
            {...formik.getFieldProps('phoneE164')}
            type="tel"
            dir="ltr"
            autoComplete="off"
          />
        )}
      </FormField>
      <FormField
        formik={formik}
        name="preferredLocale"
        label={t('preferredLocale')}
        extra={t('preferredLocaleHint')}
        required
      >
        {(control) => (
          <Select<Locale>
            {...control}
            value={formik.values.preferredLocale}
            onChange={(value) => void formik.setFieldValue('preferredLocale', value)}
            onBlur={() => void formik.setFieldTouched('preferredLocale')}
            options={LOCALES.map((locale) => ({ value: locale, label: tLocale(locale) }))}
          />
        )}
      </FormField>
      <FormField
        formik={formik}
        name="roleIds"
        label={t('roles')}
        extra={self ? t('ownRolesFixed') : undefined}
        required
      >
        {(control) => (
          <Select<string[]>
            {...control}
            mode="multiple"
            disabled={self}
            value={formik.values.roleIds}
            onChange={(value) => void formik.setFieldValue('roleIds', value)}
            onBlur={() => void formik.setFieldTouched('roleIds')}
            optionFilterProp="label"
            options={roles.map((role) => ({ value: role.id, label: role.name }))}
          />
        )}
      </FormField>
      <Space>
        <Button type="primary" htmlType="submit" loading={formik.isSubmitting}>
          {staff ? t('save') : t('sendInvite')}
        </Button>
        <Button onClick={onDone}>{t('cancel')}</Button>
      </Space>
    </FormikForm>
  );
}
