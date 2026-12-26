'use client';

import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  EditOutlined,
} from '@ant-design/icons';
import { type Locale } from '@storeapp/shared';
import { App, Button, Drawer, Popconfirm, Space, Table, type TableProps, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { useErrorText } from '@/components/common/use-error-text';
import {
  type Attribute,
  type AttributeValue,
  useAttributeValuesQuery,
  useDeleteAttributeValueMutation,
  useReorderAttributeValuesMutation,
} from '@/features/catalog/catalog-api';
import { shifted } from '@/features/catalog/category-tree';
import { localLabel, localName } from '@/features/catalog/localized';
import styles from '../catalog.module.scss';
import { ValueForm } from './value-form';

interface ValuesProps {
  attribute: Attribute;
  readOnly: boolean;
}

/** The choices of a list, colour or number attribute, in display order. */
export function ValuesDrawer({
  attribute,
  readOnly,
  onClose,
}: Omit<ValuesProps, 'attribute'> & { attribute: Attribute | null; onClose: () => void }) {
  const t = useTranslations('admin.attributes.values');
  const locale = useLocale() as Locale;
  return (
    <Drawer
      open={attribute !== null}
      onClose={onClose}
      destroyOnHidden
      size={760}
      title={attribute ? t('title', { name: localName(attribute, locale) }) : null}
    >
      {attribute ? <Values attribute={attribute} readOnly={readOnly} /> : null}
    </Drawer>
  );
}

function Values({ attribute, readOnly }: ValuesProps) {
  const t = useTranslations('admin.attributes.values');
  const tAttribute = useTranslations('admin.attributes');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const { data: values = [], isFetching, error } = useAttributeValuesQuery(attribute.id);
  const [reorder] = useReorderAttributeValuesMutation();
  const [remove] = useDeleteAttributeValueMutation();
  const [editing, setEditing] = useState<AttributeValue | null>(null);
  // A new key empties the form after each added value.
  const [added, setAdded] = useState(0);

  const run = async (action: Promise<unknown>, success?: string) => {
    try {
      await action;
      if (success) void message.success(success);
    } catch (err) {
      void message.error(errorText(err));
    }
  };

  const columns: TableProps<AttributeValue>['columns'] = [
    {
      key: 'label',
      title: t('label'),
      render: (_, value) => (
        <span className={styles.value}>
          {value.colorHex ? (
            <span className={styles.swatch} style={{ background: value.colorHex }} aria-hidden />
          ) : null}
          {value.numericValue === null ? (
            localLabel(value, locale)
          ) : (
            <bdi dir="ltr">{[value.labelEn, attribute.unit].filter(Boolean).join(' ')}</bdi>
          )}
        </span>
      ),
    },
    { key: 'code', title: t('code'), render: (_, value) => <bdi dir="ltr">{value.code}</bdi> },
    {
      key: 'status',
      title: t('status'),
      render: (_, value) => (
        <Tag color={value.isActive ? 'success' : undefined}>
          {value.isActive ? tAttribute('active') : tAttribute('inactive')}
        </Tag>
      ),
    },
    {
      key: 'actions',
      title: t('actions'),
      render: (_, value, index) => {
        if (readOnly) return null;
        const name = localLabel(value, locale);
        const move = (by: -1 | 1) => {
          const next = shifted(values, index, by);
          if (!next) return;
          void run(reorder({ attributeId: attribute.id, ids: next.map((v) => v.id) }).unwrap());
        };
        return (
          <Space size={4}>
            <Button
              size="small"
              icon={<ArrowUpOutlined />}
              aria-label={t('moveUp', { name })}
              disabled={isFetching || index === 0}
              onClick={() => move(-1)}
            />
            <Button
              size="small"
              icon={<ArrowDownOutlined />}
              aria-label={t('moveDown', { name })}
              disabled={isFetching || index === values.length - 1}
              onClick={() => move(1)}
            />
            <Button
              size="small"
              icon={<EditOutlined />}
              aria-label={t('edit', { name })}
              onClick={() => setEditing(value)}
            />
            <Popconfirm
              title={t('confirmDelete', { name })}
              okText={t('deleteOk')}
              cancelText={t('cancel')}
              okButtonProps={{ danger: true }}
              onConfirm={() => {
                if (editing?.id === value.id) setEditing(null);
                return run(
                  remove({
                    attributeId: attribute.id,
                    id: value.id,
                    version: value.version,
                  }).unwrap(),
                  t('deleted'),
                );
              }}
            >
              <Button
                size="small"
                danger
                icon={<DeleteOutlined />}
                aria-label={t('delete', { name })}
              />
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <ApiErrorAlert error={error} className={styles.alert} />
      {!readOnly ? (
        <ValueForm
          key={editing ? `${editing.id}-${editing.version}` : `new-${added}`}
          attribute={attribute}
          value={editing}
          onDone={() => {
            setEditing(null);
            setAdded((n) => n + 1);
          }}
        />
      ) : null}
      <Table<AttributeValue>
        size="small"
        rowKey="id"
        columns={columns}
        dataSource={values}
        loading={isFetching}
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: t('empty') }}
      />
    </>
  );
}
