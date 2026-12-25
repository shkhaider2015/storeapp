'use client';

import { type ReactNode, useState } from 'react';
import { Provider } from 'react-redux';
import { type ThemeMode } from '@/theme/css-vars';
import { makeStore } from './make-store';

/** Creates the Redux store once per request/page load, seeded with the server's theme. */
export function StoreProvider({
  themeMode,
  children,
}: {
  themeMode: ThemeMode;
  children: ReactNode;
}) {
  const [store] = useState(() => makeStore({ ui: { themeMode } }));
  return <Provider store={store}>{children}</Provider>;
}
