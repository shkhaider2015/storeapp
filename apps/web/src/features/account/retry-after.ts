import { ErrorCode } from '@storeapp/shared';
import { isApiError } from '@/lib/api/api-error';

/** How long to wait before asking for another code or email (429 OTP_RATE_LIMITED). */
export function retryAfterSeconds(error: unknown): number | null {
  if (!isApiError(error) || error.code !== ErrorCode.OTP_RATE_LIMITED) return null;
  const detail = error.details.find((d) => d.field === 'retryAfterSeconds');
  const seconds = Number(detail?.message);
  return Number.isInteger(seconds) && seconds > 0 ? seconds : null;
}
