import { type Schema } from '@storeapp/api-client';
import { type Locale } from '@storeapp/shared';
import { localLabel, localName } from '@/features/catalog/localized';

export interface OptionText {
  name: string;
  value: string;
}

/** What was chosen of a product, in the page's language: Size: M, Volume: 100 ml. */
export function optionTexts(options: readonly Schema<'CartOptionDto'>[], locale: Locale) {
  return options.map((option): OptionText => ({
    name: localName(option, locale),
    value: [localLabel(option, locale), option.unit].filter(Boolean).join(' '),
  }));
}
