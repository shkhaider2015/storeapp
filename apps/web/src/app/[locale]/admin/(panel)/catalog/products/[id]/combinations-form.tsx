'use client';

import { App, Button, Input, InputNumber, Space, Table, type TableProps, Tag } from 'antd';
import { type FormikErrors, useFormik } from 'formik';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { ApiErrorAlert } from '@/components/admin/api-error-alert';
import { FormikForm } from '@/components/admin/formik-form';
import { combinationRows, toCombinations } from '@/features/catalog/product-form';
import {
  type CombinationPreview,
  useGenerateVariantsMutation,
} from '@/features/catalog/products-api';
import {
  type CombinationFormRow,
  type CombinationsFormValues,
  combinationsSchema,
} from '@/forms/product';
import { serverFieldErrors } from '@/forms/server-errors';
import { isApiError } from '@/lib/api/api-error';
import styles from '../../catalog.module.scss';

type Column = 'sku' | 'price' | 'compareAtPrice' | 'weightGrams' | 'stock';
type Fill = Pick<CombinationFormRow, Exclude<Column, 'sku'>>;

const EMPTY_FILL: Fill = { price: '', compareAtPrice: '', weightGrams: null, stock: null };
const isText = (column: Column): column is 'sku' | 'price' | 'compareAtPrice' =>
  column === 'sku' || column === 'price' || column === 'compareAtPrice';

interface Row {
  index: number;
  label: string;
  exists: boolean;
  values: CombinationFormRow;
  errors: FormikErrors<CombinationFormRow> | undefined;
  /** After the first try, leaving a field checks the form again. */
  submitted: boolean;
}

/** The previewed combinations as an editable table; the ticked ones are created together. */
export function CombinationsForm({
  productId,
  preview,
  labels,
  canSetStock,
  onClose,
}: {
  productId: string;
  preview: readonly CombinationPreview[];
  /** The name of each combination; empty for a product without choices. */
  labels: readonly string[];
  canSetStock: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('admin.products.variants');
  const tv = useTranslations('validation');
  const { message } = App.useApp();
  const [generate, { error }] = useGenerateVariantsMutation();
  const [fill, setFill] = useState<Fill>(EMPTY_FILL);
  const schema = useMemo(() => combinationsSchema(tv), [tv]);

  const formik = useFormik<CombinationsFormValues>({
    initialValues: { rows: combinationRows(preview) },
    validationSchema: schema,
    // Up to 200 rows: check when a field is left, not at every key.
    validateOnChange: false,
    onSubmit: async ({ rows }, helpers) => {
      const { combinations, rowIndexes } = toCombinations(preview, rows);
      try {
        await generate({ id: productId, combinations }).unwrap();
        void message.success(t('generate.created', { count: combinations.length }));
        onClose();
      } catch (err) {
        if (!isApiError(err)) return;
        // `combinations.0` is the first ticked row, not the first row.
        const details = err.details.map((detail) => ({
          ...detail,
          field: detail.field?.replace(
            /^combinations\.(\d+)/,
            (_, sent: string) => `rows.${rowIndexes[Number(sent)]}`,
          ),
        }));
        const mapped = serverFieldErrors<CombinationsFormValues>({ ...err, details }, tv, ['rows']);
        if (mapped) helpers.setErrors(mapped.errors);
      }
    },
  });

  const { rows } = formik.values;
  const submitted = formik.submitCount > 0;
  const rowErrors = formik.errors.rows;
  const data: Row[] = rows.map((values, index) => ({
    index,
    label: labels[index] || t('single'),
    exists: preview[index]!.existingVariantId !== null,
    values,
    submitted,
    errors:
      submitted && Array.isArray(rowErrors)
        ? (rowErrors[index] as FormikErrors<CombinationFormRow> | undefined)
        : undefined,
  }));
  const count = rows.filter((row) => row.include).length;

  const title: Record<Column, string> = {
    sku: t('sku'),
    price: t('price'),
    compareAtPrice: t('oldPrice'),
    weightGrams: t('weight'),
    stock: t('stock'),
  };
  const columns: Column[] = [
    'sku',
    'price',
    'compareAtPrice',
    'weightGrams',
    ...(canSetStock ? (['stock'] as const) : []),
  ];
  const fillColumns = columns.filter((column) => column !== 'sku');

  const applyFill = () => {
    const filled = Object.fromEntries(
      Object.entries(fill).filter(([, value]) => value !== null && value !== ''),
    );
    void formik.setFieldValue(
      'rows',
      rows.map((row) => (row.include ? { ...row, ...filled } : row)),
      submitted,
    );
  };

  const tableColumns: TableProps<Row>['columns'] = [
    {
      key: 'options',
      title: t('options'),
      render: (_, row) => (
        <Space size={8}>
          {row.label}
          {row.exists ? <Tag>{t('generate.exists')}</Tag> : null}
        </Space>
      ),
    },
    ...columns.map((column) => ({
      key: column,
      title: title[column],
      // Only the changed row renders again while typing.
      shouldCellUpdate: (row: Row, previous: Row) =>
        row.values !== previous.values ||
        row.errors !== previous.errors ||
        row.submitted !== previous.submitted,
      render: (_: unknown, row: Row) =>
        row.exists ? (
          column === 'sku' && <bdi dir="ltr">{row.values.sku}</bdi>
        ) : (
          <>
            <Cell
              column={column}
              value={row.values[column]}
              label={t('generate.cell', { field: title[column], name: row.label })}
              invalid={Boolean(row.errors?.[column])}
              disabled={!row.values.include}
              onChange={(value) => void formik.setFieldValue(`rows.${row.index}.${column}`, value)}
              onBlur={() => row.submitted && void formik.validateForm()}
            />
            {row.errors?.[column] ? (
              <small className={styles.cellError}>{row.errors[column]}</small>
            ) : null}
          </>
        ),
    })),
  ];

  return (
    <FormikForm formik={formik}>
      <div className={styles.fill}>
        <span className={styles.fillTitle}>{t('generate.fill')}</span>
        {fillColumns.map((column) => (
          <div key={column}>
            <div aria-hidden>{title[column]}</div>
            <Cell
              column={column}
              value={fill[column as keyof Fill]}
              label={t('generate.fillLabel', { field: title[column] })}
              onChange={(value) => setFill((current) => ({ ...current, [column]: value }))}
            />
          </div>
        ))}
        <Button onClick={applyFill}>{t('generate.apply')}</Button>
      </div>
      <ApiErrorAlert error={error} className={styles.alert} />
      <Table<Row>
        size="small"
        rowKey="index"
        columns={tableColumns}
        dataSource={data}
        pagination={false}
        scroll={{ x: 'max-content' }}
        rowSelection={{
          selectedRowKeys: data.filter((row) => row.values.include).map((row) => row.index),
          getTitleCheckboxProps: () => ({ 'aria-label': t('generate.includeAll') }),
          getCheckboxProps: (row) => ({
            disabled: row.exists,
            'aria-label': t('generate.include', { name: row.label }),
          }),
          onChange: (keys) => {
            const included = new Set(keys);
            void formik.setFieldValue(
              'rows',
              rows.map((row, index) =>
                row.include === included.has(index)
                  ? row
                  : { ...row, include: included.has(index) },
              ),
              submitted,
            );
          },
        }}
      />
      <Space className={styles.formActions}>
        <Button
          type="primary"
          htmlType="submit"
          loading={formik.isSubmitting}
          disabled={count === 0}
        >
          {t('generate.submit', { count })}
        </Button>
        <Button onClick={onClose}>{t('cancel')}</Button>
        {preview.every((c) => c.existingVariantId) ? <span>{t('generate.allExist')}</span> : null}
      </Space>
    </FormikForm>
  );
}

function Cell({
  column,
  value,
  label,
  invalid = false,
  disabled,
  onChange,
  onBlur,
}: {
  column: Column;
  value: string | number | null;
  label: string;
  invalid?: boolean;
  disabled?: boolean;
  onChange: (value: string | number | null) => void;
  onBlur?: () => void;
}) {
  const props = {
    'aria-label': label,
    'aria-invalid': invalid || undefined,
    status: invalid ? ('error' as const) : undefined,
    disabled,
    onBlur,
  };
  return isText(column) ? (
    <Input
      {...props}
      className={column === 'sku' ? styles.skuCell : styles.cell}
      dir="ltr"
      autoComplete="off"
      inputMode={column === 'sku' ? undefined : 'decimal'}
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value)}
    />
  ) : (
    <InputNumber<number>
      {...props}
      className={styles.cell}
      min={0}
      value={value as number | null}
      onChange={onChange}
    />
  );
}
