import { defineConfig, devices } from '@playwright/test';
import { INTERNAL_API_SECRET } from './tests/support';

/**
 * Browser tests against the built API and web app (docs/conventions/testing.md).
 * The API uses the storeapp_test database and Redis DB 15, never development data;
 * global-setup.ts migrates and reseeds them before the servers start.
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 3101);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3100);
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './tests',
  // One database for every test: run in order, one browser at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  globalSetup: './global-setup.ts',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    timezoneId: 'Asia/Karachi',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // E2E_BROWSER_CHANNEL=chrome uses the installed Google Chrome instead of Playwright's
        // Chromium (for machines Playwright's browser builds don't support).
        channel: process.env.E2E_BROWSER_CHANNEL || undefined,
      },
      // Project servers start after globalSetup has prepared the database.
      webServer: [
        {
          // Built API (`pnpm --filter @storeapp/api build`), pointed at test resources.
          command: 'node --env-file-if-exists=.env -r ./test/support/test-env.js dist/main.js',
          cwd: '../apps/api',
          url: `http://localhost:${API_PORT}/api/v1/health/live`,
          env: {
            API_PORT: String(API_PORT),
            WEB_BASE_URL: `http://localhost:${WEB_PORT}`,
            TEST_INTERNAL_API_SECRET: INTERNAL_API_SECRET,
          },
          reuseExistingServer: false,
          timeout: 60_000,
          stdout: 'ignore',
          stderr: 'pipe',
        },
        {
          // Built web app (`pnpm --filter @storeapp/web build`).
          command: `pnpm exec next start --port ${WEB_PORT}`,
          cwd: '../apps/web',
          url: `http://localhost:${WEB_PORT}/api/health`,
          env: {
            API_INTERNAL_URL: `http://localhost:${API_PORT}`,
            WEB_BASE_URL: `http://localhost:${WEB_PORT}`,
            INTERNAL_API_SECRET,
          },
          reuseExistingServer: false,
          timeout: 60_000,
          stdout: 'ignore',
          stderr: 'pipe',
        },
      ],
    },
  ],
});
