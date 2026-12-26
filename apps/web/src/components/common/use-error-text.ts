'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { type ApiError, ClientErrorCode, isApiError } from '@/lib/api/api-error';

/** Translated text for any failed request (`errors.<CODE>`), never the server's message. */
export function useErrorText(): (error: unknown) => string {
  const t = useTranslations('errors');
  return useCallback(
    (error: unknown) => {
      const code: ApiError['code'] = isApiError(error) ? error.code : ClientErrorCode.UNKNOWN_ERROR;
      return t(code);
    },
    [t],
  );
}
