'use client';

import { Alert } from 'antd';
import { useTranslations } from 'next-intl';
import { isApiError } from '@/lib/api/api-error';
import { useErrorText } from '@/components/common/use-error-text';

/** A failed request as a translated alert, with the request ID for support. */
export function ApiErrorAlert({ error, className }: { error: unknown; className?: string }) {
  const errorText = useErrorText();
  const t = useTranslations('common');
  if (!error) return null;
  const requestId = isApiError(error) ? error.requestId : undefined;
  return (
    <Alert
      className={className}
      type="error"
      showIcon
      role="alert"
      title={errorText(error)}
      description={
        requestId ? (
          <>
            {t('requestId')} <bdi dir="ltr">{requestId}</bdi>
          </>
        ) : undefined
      }
    />
  );
}
