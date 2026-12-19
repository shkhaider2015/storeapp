/**
 * Points the app at test resources, so e2e runs never touch development data:
 * TEST_DB_NAME (default storeapp_test) and Redis database TEST_REDIS_DB (default 15).
 */
function applyTestEnv(env = process.env) {
  env.NODE_ENV = 'test';
  env.LOG_LEVEL = env.TEST_LOG_LEVEL || 'silent';
  env.DB_NAME = env.TEST_DB_NAME || 'storeapp_test';
  const redis = new URL(env.REDIS_URL || 'redis://localhost:6379');
  redis.pathname = `/${env.TEST_REDIS_DB || '15'}`;
  env.REDIS_URL = redis.toString();
  env.SENTRY_DSN = '';
}

applyTestEnv();
module.exports = { applyTestEnv };
