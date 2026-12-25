import next from '@storeapp/config/eslint/next';

const config = [...next, { ignores: ['next-env.d.ts', 'storybook-static/'] }];

export default config;
