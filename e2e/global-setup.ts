import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * Migrates and reseeds the test database and clears test Redis with the API's own e2e
 * setup (apps/api/test/support/global-setup.js), in a child process so the test
 * environment it applies doesn't leak into the servers Playwright starts.
 */
export default function globalSetup(): void {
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
