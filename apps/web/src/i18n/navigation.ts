import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/** Locale-aware Link, redirect and router: keep the current locale prefix. */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
