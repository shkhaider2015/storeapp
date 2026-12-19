# Frontend conventions (apps/web)

Design background: [01-architecture.md §3, §7](../01-architecture.md),
[06-folder-structure.md](../06-folder-structure.md),
[10-theme-i18n-ui.md](../10-theme-i18n-ui.md). Styling, theme and translation rules are
in [i18n-and-theming.md](i18n-and-theming.md).

## Routing

- App Router with a `[locale]` segment (`/en`, `/ur`).
- `app/[locale]/(store)/` is the customer-facing storefront (Claymorphism).
- `app/[locale]/admin/` is the protected staff area (plain Ant Design, no analytics,
  never cached).
- `middleware.ts` handles locale routing and redirects unauthenticated admin requests.

## Rendering

| Page type | Mode |
|---|---|
| Product, category, content pages | ISR with tags (`product:{id}`, `category:{id}`), revalidated on demand by the API |
| Public tracking `/[locale]/track/[token]` | Dynamic SSR, `no-store`, `noindex` |
| Cart, checkout, account | SSR shell + client components |
| Admin | Dynamic, client-heavy |

- Prefer server components; add `"use client"` only where interaction or browser APIs are
  needed, as low in the tree as possible.
- Server components fetch through the typed fetch wrapper in `lib/`, forwarding cookies
  to the internal API URL.

## Data and state

- Client data fetching and mutations use RTK Query endpoints in `features/<domain>/`.
- Plain Redux slices only for UI state (theme, locale, cart drawer). Don't copy server
  data into slices.
- The Redux store is created per request (`makeStore()` in a client `StoreProvider`);
  never a module-level singleton.
- API types come from `packages/api-client` (generated). Don't hand-write API response
  types.
- Show API error messages by translating the error `code` (`errors.<CODE>`), not the
  server's message text.

## Prices and totals

- The web only **displays** amounts the API returns (quote, cart, order). It never
  computes totals, discounts or fees itself.
- Format money and numbers only through `formatMoney()` / `formatNumber()` from
  `packages/shared`.

## Forms

- Formik + Yup for every form. Yup schemas live in `forms/` and import limits and regexes
  from `packages/shared`.
- Server validation errors map back onto fields from `error.details`.
- Bilingual admin forms use `BilingualField` (EN and UR side by side, UR input `dir="rtl"`
  in the Urdu font).

## Permissions in the UI

- Menus, pages and buttons check permission codes from `packages/shared` through
  `PermissionGate` / a `usePermissions()` hook. This is for convenience only; the API is
  the real control.
- Status action buttons come from the shared transition tables, not hand-written
  conditions.

## Components

- Reusable components live in `components/{clay,store,admin,common}` and each one has a
  Storybook story covering light/dark × LTR/RTL (and en/ur where it shows text).
- `components/clay` may only be used from `(store)` routes and store components.
- Component styles in a co-located `*.module.scss`.

## Images

- Always `next/image` with the custom loader that picks our pre-generated renditions
  (160/480/960/1600). Set `sizes` correctly; `priority` only for the main product image.

## SEO and analytics

- Product pages: localized metadata, Open Graph, JSON-LD `Product`, hreflang alternates.
- Analytics events go through `lib/analytics` (GA4 + Meta), only when IDs are set in
  settings, never on admin routes. `purchase` fires once per order.

## Errors

- Sentry is set up in `sentry.*.config.ts` with PII scrubbing; don't add another error
  reporter.
- Use route `error.tsx` / `not-found.tsx` boundaries with translated copy.
