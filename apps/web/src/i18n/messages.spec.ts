import { ALL_PERMISSIONS, ErrorCode, PermissionGroup, SLA_ORDER_STATUSES } from '@storeapp/shared';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ClientErrorCode } from '@/lib/api/api-error';

type Messages = { [key: string]: string | Messages };

const load = (locale: string) =>
  JSON.parse(readFileSync(join(__dirname, 'messages', `${locale}.json`), 'utf8')) as Messages;
const en = load('en');
const ur = load('ur');

function flatten(messages: Messages, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

/** ICU argument names, e.g. `{count, plural, …}` and `{name}` → count, name. */
function argumentsOf(message: string): string[] {
  const names = new Set<string>();
  for (const match of message.matchAll(/\{\s*([A-Za-z_]\w*)\s*(?:[,}])/g)) names.add(match[1]!);
  return [...names].sort();
}

const enFlat = flatten(en);
const urFlat = flatten(ur);

describe('translations (CLAUDE.md rule 20)', () => {
  it('en.json and ur.json have the same keys', () => {
    expect([...urFlat.keys()].sort()).toEqual([...enFlat.keys()].sort());
  });

  it('no message is empty', () => {
    const empty = [...enFlat, ...urFlat]
      .filter(([, value]) => value.trim() === '')
      .map(([key]) => key);
    expect(empty).toEqual([]);
  });

  it('each Urdu message takes the same arguments as the English one', () => {
    const mismatched = [...enFlat]
      .filter(
        ([key, value]) => argumentsOf(urFlat.get(key) ?? '').join() !== argumentsOf(value).join(),
      )
      .map(([key]) => key);
    expect(mismatched).toEqual([]);
  });

  it('uses Western digits only (rule 21)', () => {
    const eastern = [...urFlat].filter(([, value]) => /[\u0660-\u0669\u06F0-\u06F9]/.test(value));
    expect(eastern.map(([key]) => key)).toEqual([]);
  });

  it('isolates phone numbers and URLs inside Urdu text, so the bidi algorithm keeps them whole', () => {
    // `+92…` and `https://` start or end with neutral characters that right-to-left text
    // reorders (`923001234567+`). Wrap them in U+2066 … U+2069 (left-to-right isolate).
    const exposed = [...urFlat].filter(([, value]) => /(?<!\u2066)(\+\d|https?:\/\/)/.test(value));
    expect(exposed.map(([key]) => key)).toEqual([]);
  });

  it('translates every error code the API or the client can produce', () => {
    const codes = [...Object.values(ErrorCode), ...Object.values(ClientErrorCode)];
    expect(codes.filter((code) => !enFlat.has(`errors.${code}`))).toEqual([]);
  });

  it('names every permission and permission group', () => {
    expect(ALL_PERMISSIONS.filter((code) => !enFlat.has(`permissions.codes.${code}`))).toEqual([]);
    const groups = Object.values(PermissionGroup);
    expect(groups.filter((group) => !enFlat.has(`permissions.groups.${group}`))).toEqual([]);
  });

  it('labels every order status that can have an SLA', () => {
    const prefix = 'admin.settings.operational.slaStatus';
    expect(SLA_ORDER_STATUSES.filter((status) => !enFlat.has(`${prefix}.${status}`))).toEqual([]);
  });
});
