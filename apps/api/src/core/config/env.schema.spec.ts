import { EnvValidationError, parseEnv } from './env.schema';

const valid = {
  DB_HOST: 'localhost',
  DB_NAME: 'storeapp',
  DB_USER: 'app_rw',
  DB_PASSWORD: 'secret-value',
  REDIS_URL: 'redis://localhost:6379',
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
