/** API e2e tests: real Postgres (test database) and Redis (test DB index), mock providers. */
/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '..',
  roots: ['<rootDir>/test'],
  testRegex: '.*\\.e2e-spec\\.ts$',
  // TS151002: ts-jest notes that nodenext prefers isolatedModules; full type-checking is wanted here.
  transform: { '^.+\\.ts$': ['ts-jest', { diagnostics: { ignoreCodes: [151002] } }] },
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/test/support/test-env.js'],
  globalSetup: '<rootDir>/test/support/global-setup.js',
  testTimeout: 20000,
};
