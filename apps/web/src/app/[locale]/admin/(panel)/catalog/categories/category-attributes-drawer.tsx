'use client';

import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined } from '@ant-design/icons';
import {
  ATTRIBUTE_TYPE_RULES,
  AttributeRole,
  CatalogLimits,
  FilterDisplay,
  type Locale,
} from '@storeapp/shared';
import {
  App,
  Button,
  Checkbox,
  Drawer,
  Select,
  Space,
  Spin,
  Table,
  type TableProps,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useFormik } from 'formik';
import { useLocale, useTranslations } from 'next-intl';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormikForm } from '@/components/admin/formik-form';
import {
  type AssignedAttribute,
  type Category,
  type CategoryAttribute,
  type CategoryAttributes,
  useAttributesQuery,
  useCategoryAttributesQuery,
  useReplaceCategoryAttributesMutation,
} from '@/features/catalog/catalog-api';
import { shifted } from '@/features/catalog/category-tree';
import { localName } from '@/features/catalog/localized';
import styles from '../catalog.module.scss';

type Inherited = CategoryAttributes['inherited'][number];

interface DrawerProps {
  category: Category;
  readOnly: boolean;
  onClose: () => void;
}

/** What a category's products have: inherited attributes and the ones assigned here. */
export function CategoryAttributesDrawer({
  category,
  ...props
}: Omit<DrawerProps, 'category'> & { category: Category | null }) {
  const t = useTranslations('admin.categories.assign');
  const locale = useLocale() as Locale;
  return (
    <Drawer
      open={category !== null}
      onClose={props.onClose}
      destroyOnHidden
      size={920}
      title={category ? t('title', { name: localName(category, locale) }) : null}
    >
      {category ? <Assignments category={category} {...props} /> : null}
    </Drawer>
  );
}

function Assignments({ category, ...props }: DrawerProps) {
  const { currentData, error } = useCategoryAttributesQuery(category.id, {
    refetchOnMountOrArgChange: true,
  });
  if (error) return <ApiErrorAlert error={error} />;
  if (!currentData) return <Spin />;
  // Remounted when the assignments change, so the form never edits an old version.
  return (
    <AssignmentsForm
      key={currentData.version}
      category={category}
      assignments={currentData}
      {...props}
    />
  );
}

function AssignmentsForm({
  category,
  assignments,
  readOnly,
  onClose,
}: DrawerProps & { assignments: CategoryAttributes }) {
  const t = useTranslations('admin.categories.assign');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const { data: attributes = [] } = useAttributesQuery();
  const [replace, { error }] = useReplaceCategoryAttributesMutation();
  const inheritedById = new Map(assignments.inherited.map((a) => [a.attribute.id, a]));

  // Every control offers only valid choices, so there is nothing left to validate here.
  const formik = useFormik<{ own: CategoryAttribute[] }>({
    initialValues: { own: assignments.own },
    onSubmit: async ({ own }) => {
      try {
        await replace({
          id: category.id,
          version: assignments.version,
          attributes: own.map(({ attribute, role, isRequired, isFilterable }) => ({
            attributeId: attribute.id,
            role,
            isRequired,
            isFilterable,
          })),
        }).unwrap();
        void message.success(t('saved'));
        onClose();
      } catch {
        // Shown by ApiErrorAlert.
      }
    },
  });
  const { own } = formik.values;
  const ownIds = new Set(own.map((a) => a.attribute.id));
  const setOwn = (next: CategoryAttribute[]) => void formik.setFieldValue('own', next);
  const change = (index: number, patch: Partial<CategoryAttribute>) =>
    setOwn(own.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  const add = (attributeId: string) => {
    const inherited = inheritedById.get(attributeId);
    if (inherited) {
      const { attribute, role, isRequired, isFilterable } = inherited;
      setOwn([...own, { attribute, role, isRequired, isFilterable }]);
      return;
    }
    const attribute = attributes.find((a) => a.id === attributeId);
    if (!attribute) return;
    setOwn([
      ...own,
      {
        attribute,
        role: AttributeRole.SPECIFICATION,
        isRequired: false,
        isFilterable: attribute.filterDisplay !== FilterDisplay.NONE,
      },
    ]);
  };

  const inheritedColumns: TableProps<Inherited>['columns'] = [
    {
      key: 'attribute',
      title: t('attribute'),
      render: (_, a) => <AttributeName attribute={a.attribute} />,
    },
    { key: 'from', title: t('from'), render: (_, a) => localName(a.from, locale) },
    { key: 'role', title: t('role'), render: (_, a) => t(`roles.${a.role}`) },
    {
      key: 'required',
      title: t('required'),
      render: (_, a) => (a.isRequired ? t('yes') : t('no')),
    },
    {
      key: 'filterable',
      title: t('filterable'),
      render: (_, a) => (a.isFilterable ? t('yes') : t('no')),
    },
    {
      key: 'override',
      render: (_, a) => {
        if (ownIds.has(a.attribute.id)) return <Tag>{t('overridden')}</Tag>;
        return readOnly ? null : (
          <Button size="small" onClick={() => add(a.attribute.id)}>
            {t('override')}
          </Button>
        );
      },
    },
  ];

  const ownColumns: TableProps<CategoryAttribute>['columns'] = [
    {
      key: 'attribute',
      title: t('attribute'),
      render: (_, a) => <AttributeName attribute={a.attribute} />,
    },
    {
      key: 'role',
      title: t('role'),
      render: (_, a, index) => {
        const locked = inheritedById.has(a.attribute.id);
        const select = (
          <Select<AttributeRole>
            className={styles.role}
            aria-label={t('roleFor', { name: localName(a.attribute, locale) })}
            disabled={readOnly || locked}
            value={a.role}
            onChange={(role) => change(index, { role })}
            options={ATTRIBUTE_TYPE_RULES[a.attribute.type].roles.map((role) => ({
              value: role,
              label: t(`roles.${role}`),
            }))}
          />
        );
        return locked ? <Tooltip title={t('roleLocked')}>{select}</Tooltip> : select;
      },
    },
    {
      key: 'required',
      title: t('required'),
      render: (_, a, index) => (
        <Checkbox
          aria-label={t('requiredFor', { name: localName(a.attribute, locale) })}
          disabled={readOnly}
          checked={a.isRequired}
          onChange={(event) => change(index, { isRequired: event.target.checked })}
        />
      ),
    },
    {
      key: 'filterable',
      title: t('filterable'),
      render: (_, a, index) => {
        const noFilter = a.attribute.filterDisplay === FilterDisplay.NONE;
        return (
          <Tooltip title={noFilter ? t('noFilter') : undefined}>
            <Checkbox
              aria-label={t('filterableFor', { name: localName(a.attribute, locale) })}
              // An older assignment can still be switched off.
              disabled={readOnly || (noFilter && !a.isFilterable)}
              checked={a.isFilterable}
              onChange={(event) => change(index, { isFilterable: event.target.checked })}
            />
          </Tooltip>
        );
      },
    },
    {
      key: 'actions',
      render: (_, a, index) => {
        if (readOnly) return null;
        const name = localName(a.attribute, locale);
        const up = shifted(own, index, -1);
        const down = shifted(own, index, 1);
        return (
          <Space size={4}>
            <Button
              size="small"
              icon={<ArrowUpOutlined />}
              aria-label={t('moveUp', { name })}
              disabled={!up}
              onClick={() => up && setOwn(up)}
            />
            <Button
              size="small"
              icon={<ArrowDownOutlined />}
              aria-label={t('moveDown', { name })}
              disabled={!down}
              onClick={() => down && setOwn(down)}
            />
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              aria-label={t('remove', { name })}
              onClick={() => setOwn(own.filter((_item, i) => i !== index))}
            />
          </Space>
        );
      },
    },
  ];

  return (
    <FormikForm formik={formik}>
      <ApiErrorAlert error={error} className={styles.alert} />
      {category.parentId ? (
        <section className={styles.section}>
          <Typography.Title level={5} className={styles.sectionTitle}>
            {t('inherited')}
          </Typography.Title>
          <Table<Inherited>
            size="small"
            rowKey={(a) => a.attribute.id}
            columns={inheritedColumns}
            dataSource={assignments.inherited}
            pagination={false}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: t('inheritedEmpty') }}
          />
        </section>
      ) : null}
      <section className={styles.section}>
        <Typography.Title level={5} className={styles.sectionTitle}>
          {t('own')}
        </Typography.Title>
        <Typography.Paragraph type="secondary">
          {t('ownHint')} {t('roleHint')}
        </Typography.Paragraph>
        <Table<CategoryAttribute>
          size="small"
          rowKey={(a) => a.attribute.id}
          columns={ownColumns}
          dataSource={own}
          pagination={false}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: t('ownEmpty') }}
        />
        {!readOnly && own.length < CatalogLimits.CATEGORY_ATTRIBUTES_MAX ? (
          <Select<string>
            className={styles.add}
            aria-label={t('add')}
            placeholder={t('add')}
            // Always empty: choosing one adds a row above.
            value={null}
            showSearch={{ optionFilterProp: 'label' }}
            onChange={add}
            options={attributes
              .filter((a) => !ownIds.has(a.id))
              .map((a) => ({ value: a.id, label: localName(a, locale) }))}
          />
        ) : null}
      </section>
      <Space>
        {!readOnly ? (
          <Button
            type="primary"
            htmlType="submit"
            loading={formik.isSubmitting}
            disabled={!formik.dirty}
          >
            {t('save')}
          </Button>
        ) : null}
        <Button onClick={onClose}>{t('close')}</Button>
      </Space>
    </FormikForm>
  );
}

function AttributeName({ attribute }: { attribute: AssignedAttribute }) {
  const t = useTranslations('admin.categories.assign');
  const locale = useLocale() as Locale;
  return (
    <Space size={4}>
      {localName(attribute, locale)}
      {!attribute.isActive ? <Tag>{t('inactive')}</Tag> : null}
    </Space>
  );
}
