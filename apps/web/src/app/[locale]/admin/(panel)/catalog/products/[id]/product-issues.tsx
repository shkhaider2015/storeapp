'use client';

import { type Locale, ProductIssueCode, ProductStatus } from '@storeapp/shared';
import { Alert, Button } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { type AssignedAttribute } from '@/features/catalog/catalog-api';
import { localName } from '@/features/catalog/localized';
import { type Product, type ProductIssue } from '@/features/catalog/products-api';
import styles from '../../catalog.module.scss';

export type ProductTab = 'details' | 'specifications' | 'variants' | 'images';

/** Where each problem is fixed. */
const ISSUE_TAB: Record<ProductIssueCode, ProductTab> = {
  URDU_REQUIRED: 'details',
  SPECIFICATION_REQUIRED: 'specifications',
  SPECIFICATION_URDU_REQUIRED: 'specifications',
  AXIS_REQUIRED: 'variants',
  ACTIVE_VARIANT_REQUIRED: 'variants',
};

/** Message keys of the bilingual fields. */
const FIELD_LABEL = {
  nameUr: 'name',
  shortDescriptionUr: 'shortDescription',
  descriptionUr: 'text',
  seoTitleUr: 'seoTitle',
  seoDescriptionUr: 'seoDescription',
} as const;

/** What is left to do before publishing, with a way to each place. Empty when ready. */
export function ProductIssues({
  product,
  attributes,
  onOpen,
}: {
  product: Pick<Product, 'status' | 'issues'>;
  attributes: readonly AssignedAttribute[];
  onOpen: (tab: ProductTab) => void;
}) {
  const t = useTranslations('admin.products.editor');
  const tForm = useTranslations('admin.products.form');
  const locale = useLocale() as Locale;
  if (!product.issues.length || product.status === ProductStatus.ARCHIVED) return null;

  const text = ({ code, field, attributeId }: ProductIssue) => {
    if (code === ProductIssueCode.ACTIVE_VARIANT_REQUIRED) return t(`issues.${code}`);
    if (code === ProductIssueCode.URDU_REQUIRED) {
      return t(`issues.${code}`, { field: tForm(FIELD_LABEL[field as keyof typeof FIELD_LABEL]) });
    }
    const attribute = attributes.find((a) => a.id === attributeId);
    return t(`issues.${code}`, { attribute: attribute ? localName(attribute, locale) : '' });
  };
  const published = product.status === ProductStatus.PUBLISHED;

  return (
    <Alert
      className={styles.alert}
      type={published ? 'warning' : 'info'}
      showIcon
      title={published ? t('issues.publishedTitle') : t('issues.title')}
      description={
        <ul className={styles.issues}>
          {product.issues.map((issue) => {
            const tab = ISSUE_TAB[issue.code];
            return (
              <li key={`${issue.code}-${issue.field ?? issue.attributeId ?? ''}`}>
                {text(issue)}{' '}
                <Button type="link" size="small" onClick={() => onOpen(tab)}>
                  {t('issues.open', { tab: t(`tabs.${tab}`) })}
                </Button>
              </li>
            );
          })}
        </ul>
      }
    />
  );
}
