/**
 * Points the app at test resources, so e2e runs never touch development data:
 * TEST_DB_NAME (default storeapp_test) and Redis database TEST_REDIS_DB (default 15).
 * Values that must not come from .env (copied from .env.example in CI) are always set.
 */
function applyTestEnv(env = process.env) {
  env.NODE_ENV = 'test';
  env.LOG_LEVEL = env.TEST_LOG_LEVEL || 'silent';
  env.DB_NAME = env.TEST_DB_NAME || 'storeapp_test';
  const redis = new URL(env.REDIS_URL || 'redis://localhost:6379');
  redis.pathname = `/${env.TEST_REDIS_DB || '15'}`;
  env.REDIS_URL = redis.toString();
  env.SENTRY_DSN = '';
  env.JWT_ACCESS_SECRET = env.JWT_ACCESS_SECRET || 'e2e-only-access-token-secret-0123456789';
  env.EMAIL_PROVIDER = 'mock';
  env.MESSAGING_PROVIDER = 'mock';
  env.STORAGE_PROVIDER = 'mock';
  env.PAYMENT_PROVIDER = 'mock';
  env.PDF_RENDERER = 'mock';
  // Off unless asked for (the browser tests do), so no test run calls a web app by accident.
  env.INTERNAL_API_SECRET = env.TEST_INTERNAL_API_SECRET || '';
  // Suites sign in many times from one address, so .env's limit (10) would fail them;
  // the auth limit has its own test with a low limit (createTestApp override).
  env.AUTH_THROTTLE_LIMIT = env.TEST_AUTH_THROTTLE_LIMIT || '1000';
  // The seeded SUPER_ADMIN the suites sign in as (see test/support/staff.ts).
  env.SEED_SUPERADMIN_EMAIL = 'superadmin@e2e.test';
  env.SEED_SUPERADMIN_NAME = 'E2E Super Admin';
  env.SEED_SUPERADMIN_PASSWORD = 'e2e-temporary-password';
}

applyTestEnv();
module.exports = { applyTestEnv };
