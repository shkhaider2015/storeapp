import { ErrorCode } from '@storeapp/shared';
import { errorNumber, isApiError } from '@/lib/api/api-error';

/** How long to wait before asking for another code or email (429 OTP_RATE_LIMITED). */
export function retryAfterSeconds(error: unknown): number | null {
  if (!isApiError(error) || error.code !== ErrorCode.OTP_RATE_LIMITED) return null;
  return errorNumber(error, 'retryAfterSeconds');
}
