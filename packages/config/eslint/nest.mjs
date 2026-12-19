import globals from 'globals';
import tseslint from 'typescript-eslint';
import base from './base.mjs';

/** NestJS (apps/api). */
export default tseslint.config(...base, {
  languageOptions: { globals: { ...globals.node, ...globals.jest } },
  rules: {
    // Nest's DI reads constructor parameter types at runtime; type-only imports break it.
    '@typescript-eslint/consistent-type-imports': 'off',
  },
});
