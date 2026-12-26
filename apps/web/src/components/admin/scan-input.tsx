'use client';

import { BarcodeOutlined } from '@ant-design/icons';
import { FulfillmentLimits } from '@storeapp/shared';
import { Input, type InputRef, Typography } from 'antd';
import { useId, useRef, useState } from 'react';
import styles from './scan-input.module.scss';

export interface ScanFeedback {
  type: 'success' | 'warning' | 'danger';
  text: string;
}

/**
 * Takes codes one after the other, from a scanner (which types and presses Enter) or by hand.
 * Keeps the focus and says what became of each code, also to screen readers.
 */
export function ScanInput({
  label,
  onScan,
  disabled,
}: {
  label: string;
  onScan: (code: string) => ScanFeedback;
  disabled?: boolean;
}) {
  const id = useId();
  const input = useRef<InputRef>(null);
  const [value, setValue] = useState('');
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  return (
    <div className={styles.scan}>
      <label htmlFor={id}>{label}</label>
      <Input
        id={id}
        ref={input}
        autoFocus
        size="large"
        dir="ltr"
        autoComplete="off"
        spellCheck={false}
        prefix={<BarcodeOutlined aria-hidden />}
        maxLength={FulfillmentLimits.SCAN_MAX}
        disabled={disabled}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onPressEnter={() => {
          const code = value.trim();
          setValue('');
          input.current?.focus();
          if (code) setFeedback(onScan(code));
        }}
      />
      <Typography.Text type={feedback?.type} role="status" className={styles.feedback}>
        <bdi>{feedback?.text}</bdi>
      </Typography.Text>
    </div>
  );
}
