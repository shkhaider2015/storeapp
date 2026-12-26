'use client';

import { Patterns } from '@storeapp/shared';
import { useSyncExternalStore } from 'react';

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/**
 * The token of an emailed link, from `#token=…` (a fragment never reaches servers or Referer
 * headers): undefined while rendering on the server, null when missing or malformed.
 */
export function useLinkToken(): string | null | undefined {
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => undefined,
  );
  if (hash === undefined) return undefined;
  const token = new URLSearchParams(hash.slice(1)).get('token');
  return token && Patterns.LINK_TOKEN.test(token) ? token : null;
}
