import { type Schema } from '@storeapp/api-client';
import { ErrorCode } from '@storeapp/shared';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';

type ErrorDetail = Schema<'ErrorDetailDto'>;

/** Codes the web adds for failures that never reached the API's error envelope. */
export const ClientErrorCode = {
  NETWORK_ERROR: 'NETWORK_ERROR',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
} as const;

export type ApiErrorCode = ErrorCode | (typeof ClientErrorCode)[keyof typeof ClientErrorCode];

/** Every failed request, normalised. Show `code` translated (`errors.<code>`), not `message`. */
export interface ApiError {
  status: number;
  code: ApiErrorCode;
  details: ErrorDetail[];
  requestId?: string;
}

const KNOWN_CODES = new Set<string>(Object.values(ErrorCode));

export function toApiError(error: FetchBaseQueryError): ApiError {
  if (typeof error.status !== 'number') {
    return { status: 0, code: ClientErrorCode.NETWORK_ERROR, details: [] };
  }
  const body = (error.data ?? {}) as { error?: Partial<Schema<'ErrorBodyDto'>> };
  const code = body.error?.code;
  return {
    status: error.status,
    code: code && KNOWN_CODES.has(code) ? (code as ErrorCode) : ClientErrorCode.UNKNOWN_ERROR,
    details: body.error?.details ?? [],
    requestId: body.error?.requestId,
  };
}

export function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    'status' in value &&
    'details' in value
  );
}

/** A positive whole number the API sent along in `details`, e.g. how long to wait. */
export function errorNumber(error: ApiError, name: string): number | null {
  const value = Number(error.details.find((d) => d.field === name)?.message);
  return Number.isInteger(value) && value > 0 ? value : null;
}
