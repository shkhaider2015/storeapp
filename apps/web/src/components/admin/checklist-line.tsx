'use client';

import { type Schema } from '@storeapp/api-client';
import { formatNumber, type Locale } from '@storeapp/shared';
import { Checkbox, InputNumber, Tag } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode } from 'react';
import { MediaImage } from '@/components/common/media-image';
import { optionTexts } from '@/features/cart/option-text';
import { localText } from '@/features/catalog/localized';
import styles from './checklist-line.module.scss';

/** One product to pick or check: tick all of it, or say how many are in hand. */
export function ChecklistLine({
  line,
  onCheck,
  disabled,
  action,
}: {
  line: Schema<'TaskLineDto'>;
  /** Without it the line is only shown. */
  onCheck?: (quantity: number) => void;
  disabled?: boolean;
  action?: ReactNode;
}) {
  const t = useTranslations('admin.fulfillment.line');
  const tProblem = useTranslations('admin.fulfillment.problem');
  const locale = useLocale() as Locale;
  const { quantityExpected: expected, quantityChecked: checked, sku, previous } = line;
  const number = (value: number) => formatNumber(value, locale);
  return (
    <li className={styles.line}>
      {onCheck ? (
        <Checkbox
          className={styles.tick}
          aria-label={t('tick', { sku, expected: number(expected) })}
          checked={checked === expected}
          indeterminate={checked > 0 && checked < expected}
          disabled={disabled}
          onChange={(event) => onCheck(event.target.checked ? expected : 0)}
        />
      ) : null}
      <span className={styles.image}>
        {line.image?.renditions.length ? (
          <MediaImage image={line.image} alt="" fill sizes="72px" />
        ) : null}
      </span>
      <div className={styles.what}>
        <strong>
          <bdi>{localText(line.nameEn, line.nameUr, locale)}</bdi>
        </strong>
        <span>
          {optionTexts(line.options, locale)
            .map((option) => `${option.name}: ${option.value}`)
            .join(' · ')}
        </span>
        <span className={styles.muted}>
          <bdi dir="ltr">{sku}</bdi>
          {line.barcode ? (
            <>
              {' · '}
              {t('barcode')} <bdi dir="ltr">{line.barcode}</bdi>
            </>
          ) : null}
        </span>
        {previous ? (
          <span>
            <Tag color="error">{t('previous', { reason: tProblem(previous.reason) })}</Tag>
            {previous.note ? <bdi>{previous.note}</bdi> : null}
          </span>
        ) : null}
        {line.issue ? (
          <span>
            <Tag color="warning">{tProblem(line.issue)}</Tag>
            {line.issueNote ? <bdi>{line.issueNote}</bdi> : null}
          </span>
        ) : null}
      </div>
      <div className={styles.count}>
        {onCheck && expected > 1 ? (
          <>
            <InputNumber<number>
              aria-label={t('count', { sku })}
              min={0}
              max={expected}
              precision={0}
              disabled={disabled}
              value={checked}
              onChange={(value) => {
                if (value !== null && value !== checked) onCheck(value);
              }}
            />{' '}
            {t('of', { expected: number(expected) })}
          </>
        ) : (
          <strong>× {number(expected)}</strong>
        )}
      </div>
      {action ? <div>{action}</div> : null}
    </li>
  );
}
