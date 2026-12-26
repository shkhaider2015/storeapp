import { EnvValidationError, parseEnv } from './env.schema';

const valid = {
  DB_HOST: 'localhost',
  DB_NAME: 'storeapp',
  DB_USER: 'app_rw',
  DB_PASSWORD: 'secret-value',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'a-test-secret-that-is-at-least-32-chars',
};

describe('parseEnv', () => {
  it('applies defaults', () => {
    const env = parseEnv(valid);
    expect(env.NODE_ENV).toBe('development');
    expect(env.API_PORT).toBe(3001);
    expect(env.SWAGGER_ENABLED).toBe(true);
    expect(env.SENTRY_TRACES_SAMPLE_RATE).toBe(0.1);
    expect(env.SENTRY_ENVIRONMENT).toBe('development');
  });

  it('derives cookie and email defaults from NODE_ENV', () => {
    const dev = parseEnv(valid);
    expect(dev.COOKIE_SECURE).toBe(false);
    expect(dev.EMAIL_PROVIDER).toBe('smtp');
    const test = parseEnv({ ...valid, NODE_ENV: 'test' });
    expect(test.EMAIL_PROVIDER).toBe('mock');
    expect([dev.STORAGE_PROVIDER, test.STORAGE_PROVIDER]).toEqual(['s3', 'mock']);
    const prod = parseEnv({ ...valid, NODE_ENV: 'production' });
    expect(prod.COOKIE_SECURE).toBe(true);
  });

  it('rejects a short JWT secret, the mock email provider in production and half a seed account', () => {
    expect(() => parseEnv({ ...valid, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => parseEnv({ ...valid, NODE_ENV: 'production', EMAIL_PROVIDER: 'mock' })).toThrow(
      /EMAIL_PROVIDER/,
    );
    expect(() => parseEnv({ ...valid, SEED_SUPERADMIN_EMAIL: 'a@b.pk' })).toThrow(
      /SEED_SUPERADMIN_PASSWORD/,
    );
  });

  it('rejects the mock storage in production and half an S3 configuration', () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: 'production', STORAGE_PROVIDER: 'mock' })).toThrow(
      /STORAGE_PROVIDER/,
    );
    expect(() => parseEnv({ ...valid, S3_ACCESS_KEY_ID: 'id' })).toThrow(/S3_PUBLIC_BASE_URL/);
  });

  it('picks a messaging provider per environment and refuses test ones in production', () => {
    expect(parseEnv({ ...valid, NODE_ENV: 'test' }).MESSAGING_PROVIDER).toBe('mock');
    expect(parseEnv({ ...valid, NODE_ENV: 'development' }).MESSAGING_PROVIDER).toBe('mailbox');
    expect(parseEnv({ ...valid, NODE_ENV: 'production' }).MESSAGING_PROVIDER).toBe('twilio');
    for (const MESSAGING_PROVIDER of ['mock', 'mailbox']) {
      expect(() => parseEnv({ ...valid, NODE_ENV: 'production', MESSAGING_PROVIDER })).toThrow(
        /MESSAGING_PROVIDER/,
      );
    }
    expect(() => parseEnv({ ...valid, TWILIO_ACCOUNT_SID: `AC${'0'.repeat(32)}` })).toThrow(
      /TWILIO_AUTH_TOKEN/,
    );
  });

  it('has a mock payment gateway in development and tests, never in production', () => {
    const provider = (NODE_ENV: string) => parseEnv({ ...valid, NODE_ENV }).PAYMENT_PROVIDER;
    expect(['development', 'test', 'staging', 'production'].map(provider)).toEqual([
      'mock',
      'mock',
      'rapid',
      'rapid',
    ]);
    expect(() => parseEnv({ ...valid, NODE_ENV: 'production', PAYMENT_PROVIDER: 'mock' })).toThrow(
      /PAYMENT_PROVIDER/,
    );
  });

  it('has the mock courier in development and tests, never in production', () => {
    const mock = (NODE_ENV: string) => parseEnv({ ...valid, NODE_ENV }).MOCK_COURIER;
    expect(mock('development')).toBe(true);
    expect(mock('test')).toBe(true);
    expect(mock('production')).toBe(false);
    expect(parseEnv({ ...valid, NODE_ENV: 'test', MOCK_COURIER: 'false' }).MOCK_COURIER).toBe(
      false,
    );
    expect(() => parseEnv({ ...valid, NODE_ENV: 'production', MOCK_COURIER: 'true' })).toThrow(
      /MOCK_COURIER/,
    );
  });

  it('reads the web instances to refresh, one or several', () => {
    const urls = (extra: object) => parseEnv({ ...valid, ...extra }).WEB_REVALIDATE_URLS;
    expect(urls({ WEB_BASE_URL: 'https://shop.pk' })).toEqual(['https://shop.pk']);
    expect(urls({ WEB_REVALIDATE_URLS: 'http://web-1:3000, http://web-2:3000' })).toEqual([
      'http://web-1:3000',
      'http://web-2:3000',
    ]);
    expect(() => urls({ WEB_REVALIDATE_URLS: 'web-1' })).toThrow(/WEB_REVALIDATE_URLS/);
    expect(() => parseEnv({ ...valid, INTERNAL_API_SECRET: 'short' })).toThrow(
      /INTERNAL_API_SECRET/,
    );
  });

  it('disables Swagger by default in production', () => {
    expect(parseEnv({ ...valid, NODE_ENV: 'production' }).SWAGGER_ENABLED).toBe(false);
  });

  it('treats empty strings as unset', () => {
    expect(parseEnv({ ...valid, SENTRY_DSN: '' }).SENTRY_DSN).toBeUndefined();
  });

  it('names missing variables without echoing secret values', () => {
    const { DB_PASSWORD: _omit, ...missing } = valid;
    let error: unknown;
    try {
      parseEnv({ ...missing, REDIS_URL: 'http://not-redis' });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(EnvValidationError);
    const message = (error as Error).message;
    expect(message).toContain('DB_PASSWORD');
    expect(message).toContain('REDIS_URL');
    expect(message).not.toContain('http://not-redis');
  });
});
