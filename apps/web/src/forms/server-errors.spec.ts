import { ErrorCode } from '@storeapp/shared';
import { type ApiError } from '@/lib/api/api-error';
import { serverFieldErrors } from './server-errors';
import { testT } from './test-translator';

const failure = (details: ApiError['details']): ApiError => ({
  status: 400,
  code: ErrorCode.VALIDATION_FAILED,
  details,
});

describe('serverFieldErrors', () => {
  it('translates the rule for each rejected field, never the server text', () => {
    const result = serverFieldErrors(
      failure([
        { field: 'email', rules: ['isEmail'], message: 'email must be an email' },
        { field: 'name', rules: ['isString', 'maxLength'] },
      ]),
      testT,
      ['email', 'name'],
    );
    expect(result).toEqual({
      errors: { email: 'email', name: 'tooLong' },
      touched: { email: true, name: true },
    });
  });

  it('places nested fields and falls back to a generic message', () => {
    const result = serverFieldErrors(
      failure([{ field: 'socialLinks.1.url', rules: ['isUrl'] }]),
      testT,
      ['socialLinks'],
    );
    expect(result?.errors).toEqual({ socialLinks: [undefined, { url: 'invalid' }] });
  });

  it('returns null when no detail belongs to the form', () => {
    expect(
      serverFieldErrors(failure([{ field: 'other', rules: ['isEmail'] }]), testT, ['email']),
    ).toBeNull();
    expect(serverFieldErrors(failure([{ rules: ['isEmail'] }]), testT, ['email'])).toBeNull();
    // A field whose name merely starts the same is not a match.
    expect(
      serverFieldErrors(failure([{ field: 'emailAlt', rules: [] }]), testT, ['email']),
    ).toBeNull();
  });
});
