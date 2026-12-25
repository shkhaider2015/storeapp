import { defineMain } from '@storybook/nextjs-vite/node';
import path from 'node:path';
import { mergeConfig } from 'vite';

/** Storybook for reusable components (docs/conventions/frontend.md "Components"). */
export default defineMain({
  framework: '@storybook/nextjs-vite',
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  core: { disableTelemetry: true },
  // Same Sass load path as next.config.ts, so modules can `@use 'tokens'`.
  viteFinal: (config) =>
    mergeConfig(config, {
      css: { preprocessorOptions: { scss: { loadPaths: [path.resolve('src/styles')] } } },
      resolve: { alias: { '@': path.resolve('src') } },
    }),
});
