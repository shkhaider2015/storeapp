'use client';

import { formatNumber, FulfillmentStage, isChecklistComplete, type Locale } from '@storeapp/shared';
import { App, Button, Card, Progress } from 'antd';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ChecklistLine } from '@/components/admin/checklist-line';
import { type ScanFeedback, ScanInput } from '@/components/admin/scan-input';
import { useErrorText } from '@/components/common/use-error-text';
import {
  type Task,
  type TaskLine,
  useCheckItemMutation,
  useCompleteTaskMutation,
} from '@/features/fulfillment/fulfillment-api';
import { progressOf, scanLine } from '@/features/fulfillment/scan';
import styles from '../../fulfillment.module.scss';
import { MismatchModal } from './mismatch-modal';
import { PickIssueModal } from './pick-issue-modal';

/** The list of a picker or verifier: by scanner or by hand, until every unit is ticked. */
export function ChecklistCard({
  task,
  working,
  onDone,
  onSentBack,
}: {
  task: Task;
  working: boolean;
  onDone: () => void;
  onSentBack: () => void;
}) {
  const t = useTranslations('admin.fulfillment');
  const locale = useLocale() as Locale;
  const { message } = App.useApp();
  const errorText = useErrorText();
  const [check] = useCheckItemMutation();
  const [complete, completing] = useCompleteTaskMutation();
  const [problem, setProblem] = useState<TaskLine | null>(null);
  const [mismatch, setMismatch] = useState(false);
  const picking = task.stage === FulfillmentStage.PICK;
  const number = (value: number) => formatNumber(value, locale);
  const { checked, expected } = progressOf(task.lines);

  const tick = (line: TaskLine, quantityChecked: number, scannedValue?: string) => {
    if (!line.itemId) return;
    check({ id: task.id, itemId: line.itemId, quantityChecked, scannedValue })
      .unwrap()
      .catch((err: unknown) => message.error(errorText(err)));
  };
  const scan = (code: string): ScanFeedback => {
    const result = scanLine(task.lines, code);
    if (result.kind === 'unknown') {
      return { type: 'danger', text: t('scan.unknown', { code }) };
    }
    const { sku, quantityExpected } = result.line;
    if (result.kind === 'full') return { type: 'warning', text: t('scan.full', { sku }) };
    tick(result.line, result.quantityChecked, code);
    return {
      type: 'success',
      text: t('scan.ticked', {
        sku,
        checked: number(result.quantityChecked),
        expected: number(quantityExpected),
      }),
    };
  };
  const finish = () =>
    complete({ id: task.id })
      .unwrap()
      .then(onDone)
      .catch((err: unknown) => message.error(errorText(err)));

  return (
    <Card>
      {working ? <ScanInput label={t('scan.label')} onScan={scan} /> : null}
      <ul className={styles.list}>
        {task.lines.map((line) => (
          <ChecklistLine
            key={line.orderItemId}
            line={line}
            disabled={!working}
            onCheck={line.itemId ? (quantity) => tick(line, quantity) : undefined}
            action={
              working && picking ? (
                <Button
                  aria-label={t('line.reportNamed', { sku: line.sku })}
                  onClick={() => setProblem(line)}
                >
                  {t('line.report')}
                </Button>
              ) : null
            }
          />
        ))}
      </ul>
      {working ? (
        <div className={styles.footer}>
          <div className={styles.grow}>
            <Progress
              percent={Math.round((checked / Math.max(expected, 1)) * 100)}
              showInfo={false}
              aria-label={t('task.progress', {
                checked: number(checked),
                expected: number(expected),
              })}
            />
            {t('task.progress', { checked: number(checked), expected: number(expected) })}
          </div>
          {picking ? null : (
            <Button size="large" danger onClick={() => setMismatch(true)}>
              {t('mismatch.open')}
            </Button>
          )}
          <Button
            type="primary"
            size="large"
            disabled={!isChecklistComplete(task.lines)}
            loading={completing.isLoading}
            onClick={() => void finish()}
          >
            {picking ? t('task.completePick') : t('task.completeVerify')}
          </Button>
        </div>
      ) : null}
      {problem ? (
        <PickIssueModal taskId={task.id} line={problem} onClose={() => setProblem(null)} />
      ) : null}
      {mismatch ? (
        <MismatchModal task={task} onClose={() => setMismatch(false)} onDone={onSentBack} />
      ) : null}
    </Card>
  );
}
