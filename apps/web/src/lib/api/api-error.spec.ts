import { ErrorCode } from '@storeapp/shared';
import { isApiError, toApiError } from './api-error';

describe('toApiError', () => {
  it('keeps a known code, details and request ID from the envelope', () => {
    const error = toApiError({
      status: 409,
      data: {
        error: {
          code: ErrorCode.VERSION_CONFLICT,
          message: 'server text that is never shown',
          details: [{ field: 'name', rules: ['maxLength'] }],
          requestId: 'req-1',
        },
      },
    });
    expect(error).toEqual({
      status: 409,
      code: ErrorCode.VERSION_CONFLICT,
      details: [{ field: 'name', rules: ['maxLength'] }],
      requestId: 'req-1',
    });
    expect(error).not.toHaveProperty('message');
  });

  it('turns an unknown code or a non-envelope body into UNKNOWN_ERROR', () => {
    expect(toApiError({ status: 500, data: { error: { code: 'MADE_UP' } } }).code).toBe(
      'UNKNOWN_ERROR',
    );
    expect(toApiError({ status: 502, data: '<html>Bad gateway</html>' })).toEqual({
      status: 502,
      code: 'UNKNOWN_ERROR',
      details: [],
      requestId: undefined,
    });
  });

  it('treats failures that never got a response as NETWORK_ERROR', () => {
    expect(toApiError({ status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' })).toEqual({
      status: 0,
      code: 'NETWORK_ERROR',
      details: [],
    });
    expect(
      toApiError({ status: 'PARSING_ERROR', originalStatus: 200, data: '', error: 'x' }).code,
    ).toBe('NETWORK_ERROR');
  });

  it('recognises an ApiError', () => {
    expect(isApiError({ status: 0, code: 'NETWORK_ERROR', details: [] })).toBe(true);
    expect(isApiError(new Error('x'))).toBe(false);
    expect(isApiError(null)).toBe(false);
  });
});
