'use client';

import { RISK_WEIGHTS, RiskRules, type RiskSignal } from '@storeapp/shared';
import { Space, Tag, Tooltip } from 'antd';
import { useTranslations } from 'next-intl';

/** Why an order looks risky, with its score; a review is due from RiskRules.REVIEW_SCORE on. */
export function RiskSignals({ signals, score }: { signals: readonly RiskSignal[]; score: number }) {
  const t = useTranslations('admin.orders.risk');
  if (!signals.length) return <Tag color="success">{t('none')}</Tag>;
  return (
    <Space wrap size={[4, 4]}>
      <Tag color={score >= RiskRules.REVIEW_SCORE ? 'error' : 'warning'}>
        {t('score', { score })}
      </Tag>
      {signals.map((signal) => (
        <Tooltip key={signal} title={t(`hint.${signal}`)}>
          <Tag>
            {t(`signal.${signal}`)} <bdi dir="ltr">+{RISK_WEIGHTS[signal]}</bdi>
          </Tag>
        </Tooltip>
      ))}
    </Space>
  );
}
