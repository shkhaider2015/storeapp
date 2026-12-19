import { scrubUrl } from './scrub-url';

describe('scrubUrl', () => {
  it('redacts sensitive query parameters and keeps the rest', () => {
    expect(scrubUrl('/api/v1/x?token=abc&page=2&otp=1')).toBe(
      '/api/v1/x?token=%5BREDACTED%5D&page=2&otp=%5BREDACTED%5D',
    );
  });

  it('leaves URLs without a query string alone', () => {
    expect(scrubUrl('/api/v1/health/live')).toBe('/api/v1/health/live');
  });
});
