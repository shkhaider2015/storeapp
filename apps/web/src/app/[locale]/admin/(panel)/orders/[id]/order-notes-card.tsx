'use client';

import { formatDateTime, type Locale, OrderAdminLimits, OrderNoteKind } from '@storeapp/shared';
import { App, Button, Card, Input, List, Radio, Space, Tag, Typography } from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormField, FormikForm } from '@/components/admin/formik-form';
import { type AdminOrder, useAddOrderNoteMutation } from '@/features/orders/admin-orders-api';
import { orderNoteSchema } from '@/forms/order-admin';
import styles from '../orders.module.scss';

const KIND_COLOR: Record<OrderNoteKind, string | undefined> = {
  NOTE: undefined,
  CALL_REACHED: 'success',
  CALL_UNREACHABLE: 'error',
};

/** Notes only staff read, and the confirmation calls (a call nobody answered is a risk). */
export function OrderNotesCard({ order }: { order: AdminOrder }) {
  const t = useTranslations('admin.orders.notes');
  const tv = useTranslations('validation');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const [add, { error }] = useAddOrderNoteMutation();
  const schema = useMemo(() => orderNoteSchema(tv), [tv]);
  const formik = useFormik({
    initialValues: { kind: OrderNoteKind.NOTE as OrderNoteKind, body: '' },
    validationSchema: schema,
    onSubmit: async (values, { resetForm }) => {
      const { kind, body } = schema.cast(values);
      try {
        await add({ id: order.id, kind: kind as OrderNoteKind, body: body ?? null }).unwrap();
        void message.success(t('saved'));
        resetForm();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  return (
    <Card title={t('title')}>
      <FormikForm formik={formik}>
        <ApiErrorAlert error={error} className={styles.alert} />
        <FormField formik={formik} name="kind" label={t('kind')}>
          {({ id }) => (
            <Radio.Group
              id={id}
              value={formik.values.kind}
              onChange={(event) =>
                void formik.setFieldValue('kind', event.target.value as OrderNoteKind)
              }
              options={Object.values(OrderNoteKind).map((value) => ({
                value,
                label: t(`kinds.${value}`),
              }))}
            />
          )}
        </FormField>
        <FormField
          formik={formik}
          name="body"
          label={t('body')}
          required={formik.values.kind === OrderNoteKind.NOTE}
        >
          {(control) => (
            <Input.TextArea
              {...control}
              {...formik.getFieldProps('body')}
              rows={2}
              maxLength={OrderAdminLimits.NOTE_MAX}
            />
          )}
        </FormField>
        <Button htmlType="submit" loading={formik.isSubmitting}>
          {t('add')}
        </Button>
      </FormikForm>
      <List
        className={styles.preview}
        dataSource={order.notes}
        locale={{ emptyText: <Typography.Text type="secondary">{t('empty')}</Typography.Text> }}
        renderItem={(note) => (
          <List.Item>
            <Space direction="vertical" size={0}>
              <Space size="small" wrap>
                <Tag color={KIND_COLOR[note.kind]}>{t(`kinds.${note.kind}`)}</Tag>
                <span className={styles.muted}>
                  {t('by', {
                    name: note.by ?? '—',
                    time: formatDateTime(note.at, locale, 'dateTime'),
                  })}
                </span>
              </Space>
              {note.body ? <bdi>{note.body}</bdi> : null}
            </Space>
          </List.Item>
        )}
      />
    </Card>
  );
}
