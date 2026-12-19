import base from '@storeapp/config/eslint/base';

export default [
  ...base,
  {
    // packages/shared must stay framework-free (CLAUDE.md, folder structure).
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@nestjs/*', 'typeorm', 'react', 'react-dom', 'next', 'next/*', 'antd'],
              message: 'packages/shared must not import framework code.',
            },
          ],
        },
      ],
    },
  },
];
