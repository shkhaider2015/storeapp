import { parsePhoneNumberFromString } from 'libphonenumber-js/core';
import { PK_MOBILE_METADATA } from './pk-mobile.metadata';

/**
 * Customer phone numbers (`@storeapp/shared/phone`). A separate entry point, so only the
 * pages with a phone field load the parser.
 *
 * Returns a Pakistani mobile number in E.164 (`+923001234567`) from what a person types:
 * `0300 1234567`, `+92-300-1234567`, `0092…`, or with Urdu digits. Null for anything else,
 * landlines included: codes and order messages could not reach them.
 */
export function toPkMobile(input: string): string | null {
  const phone = parsePhoneNumberFromString(input, 'PK', PK_MOBILE_METADATA);
  return phone?.country === 'PK' && phone.isValid() ? phone.number : null;
}
