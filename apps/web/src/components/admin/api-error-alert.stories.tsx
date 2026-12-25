import { ErrorCode } from '@storeapp/shared';
import preview from '../../../.storybook/preview';
import { type ApiError, ClientErrorCode } from '@/lib/api/api-error';
import { ApiErrorAlert } from './api-error-alert';

const failure = (code: ApiError['code'], status: number, requestId?: string): ApiError => ({
  code,
  status,
  details: [],
  requestId,
});

/** A failed request, translated from its error code; shows the request ID for support. */
const meta = preview.meta({
  title: 'Admin/ApiErrorAlert',
  component: ApiErrorAlert,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { error: failure(ErrorCode.VERSION_CONFLICT, 409, '6f1c2b0e-8a4d-4c55-9d3e-2f7a1b9c0d11') },
  argTypes: { error: { control: false } },
});

export const WithRequestId = meta.story();

export const NetworkError = meta.story({
  args: { error: failure(ClientErrorCode.NETWORK_ERROR, 0) },
});

export const Forbidden = meta.story({
  args: { error: failure(ErrorCode.FORBIDDEN, 403, '0b8e7c5d-1f2a-4e3b-9c6d-7a8b9c0d1e2f') },
});
