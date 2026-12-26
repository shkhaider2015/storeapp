import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * `X-Twilio-Signature` of a form-encoded webhook: HMAC-SHA1, in base64 and keyed with the
 * account's auth token, of the exact URL Twilio called followed by every form field sorted
 * by name, each name directly followed by its value.
 * https://www.twilio.com/docs/usage/webhooks/webhooks-security
 */
export function twilioSignature(
  authToken: string,
  url: string,
  params: Record<string, unknown>,
): string {
  const payload = Object.keys(params)
    .sort()
    .reduce((text, name) => text + name + String(params[name]), url);
  return createHmac('sha1', authToken).update(payload, 'utf8').digest('base64');
}

export function isValidTwilioSignature(
  given: string,
  authToken: string,
  url: string,
  params: Record<string, unknown>,
): boolean {
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
