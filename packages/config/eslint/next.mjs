import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';
import base from './base.mjs';

// Hex colour literals in TS/TSX (rule 19 in CLAUDE.md): use theme tokens instead.
const HEX_COLOUR = '/^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/';

/** Next.js (apps/web). */
export default tseslint.config(
  ...base,
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: `Literal[value=${HEX_COLOUR}]`,
          message: 'No hard-coded colours. Use Ant Design tokens or var(--sa-*) CSS variables.',
        },
      ],
    },
  },
  {
    // Claymorphism is for customer-facing screens only (rule 22 in CLAUDE.md).
    files: ['src/app/*/admin/**', 'src/components/admin/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/components/clay', '**/components/clay/**', '@/components/clay*'],
              message:
                'Clay components are for the storefront only. Use plain Ant Design in admin.',
            },
          ],
        },
      ],
    },
  },
  prettier,
);
