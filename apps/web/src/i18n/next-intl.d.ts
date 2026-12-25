import type messages from './messages/en.json';
import type { routing } from './routing';

// Type-checked message keys and arguments, and a typed locale (next-intl AppConfig).
declare module 'next-intl' {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
