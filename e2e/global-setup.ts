import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';

/**
 * Migrates and reseeds the test database and clears test Redis with the API's own e2e
 * setup (apps/api/test/support/global-setup.js), in a child process so the test
 * environment it applies doesn't leak into the servers Playwright starts.
 */
export default function globalSetup(): void {
  // API answers the web kept from an earlier run: they describe a catalog that is gone.
  rmSync(path.resolve(import.meta.dirname, '../apps/web/.next/cache/fetch-cache'), {
    recursive: true,
    force: true,
  });
  const apiDir = path.resolve(import.meta.dirname, '../apps/api');
  execFileSync(
    process.execPath,
    [
      '--env-file-if-exists=.env',
      '-e',
      "require('./test/support/global-setup.js')().catch((err) => { console.error(err); process.exit(1); })",
    ],
    { cwd: apiDir, stdio: 'inherit' },
  );
}
