'use client';

import { useTranslations } from 'next-intl';
import { useErrorText } from '@/components/common/use-error-text';
import { retryAfterSeconds } from '@/features/account/retry-after';
import { type ApiErrorCode, isApiError } from '@/lib/api/api-error';
import { Notice } from './notice';

/** Longer waits read better in minutes. */
const SECONDS_UP_TO = 90;

/** A failed request in the storefront, with the request ID for support. */
export function ErrorNotice({
  error,
  texts,
  hide = [],
  className,
}: {
  error: unknown;
  /** Better words for some codes than the general ones. */
  texts?: Partial<Record<ApiErrorCode, string>>;
  /** Codes shown elsewhere, e.g. next to a field. */
  hide?: readonly ApiErrorCode[];
  className?: string;
}) {
  const t = useTranslations('common');
  const tw = useTranslations('store.auth.wait');
  const errorText = useErrorText();
  if (!error) return null;
  const known = isApiError(error) ? error : null;
  if (known && hide.includes(known.code)) return null;

  const seconds = retryAfterSeconds(error);
  if (seconds) {
    return (
      <Notice tone="error" className={className}>
        {seconds <= SECONDS_UP_TO
          ? tw('seconds', { seconds })
          : tw('minutes', { minutes: Math.ceil(seconds / 60) })}
      </Notice>
    );
  }
  return (
    <Notice tone="error" className={className}>
      <span>{(known && texts?.[known.code]) ?? errorText(error)}</span>
      {known?.requestId ? (
        <small>
          {t('requestId')} <bdi dir="ltr">{known.requestId}</bdi>
        </small>
      ) : null}
    </Notice>
  );
}
