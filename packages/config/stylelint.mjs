// Enforces the theming rules in docs/conventions/i18n-and-theming.md:
// no literal colours (use var(--sa-*)) and logical properties only (RTL).
import { fileURLToPath } from 'node:url';

// Resolved from this package so apps don't need the preset as their own dependency.
const standardScss = fileURLToPath(import.meta.resolve('stylelint-config-standard-scss'));

/** @type {import('stylelint').Config} */
export default {
  extends: [standardScss],
  rules: {
    'color-no-hex': true,
    'color-named': 'never',
    'function-disallowed-list': [
      'rgb',
      'rgba',
      'hsl',
      'hsla',
      'hwb',
      'lab',
      'lch',
      'oklab',
      'oklch',
    ],
    'property-disallowed-list': [
      [
        'left',
        'right',
        'margin-left',
        'margin-right',
        'padding-left',
        'padding-right',
        'border-left',
        'border-right',
        'border-left-width',
        'border-right-width',
        'border-left-color',
        'border-right-color',
        'border-left-style',
        'border-right-style',
        'border-top-left-radius',
        'border-top-right-radius',
        'border-bottom-left-radius',
        'border-bottom-right-radius',
      ],
      {
        message:
          'Use logical properties (margin-inline-start, inset-inline-end, ...) so RTL works.',
      },
    ],
    'declaration-property-value-disallowed-list': [
      { 'text-align': ['left', 'right'], float: ['left', 'right'], clear: ['left', 'right'] },
      { message: 'Use start/end (or inline-start/inline-end) so RTL works.' },
    ],
    'selector-class-pattern': null,
  },
};
