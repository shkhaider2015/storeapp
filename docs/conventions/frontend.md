# Frontend conventions (apps/web)

Design background: [01-architecture.md §3, §7](../01-architecture.md),
[06-folder-structure.md](../06-folder-structure.md),
[10-theme-i18n-ui.md](../10-theme-i18n-ui.md). Styling, theme and translation rules are
in [i18n-and-theming.md](i18n-and-theming.md).

## Routing

- App Router with a `[locale]` segment (`/en`, `/ur`).
- `app/[locale]/(store)/` is the customer-facing storefront (Claymorphism): `(auth)/` for the
  sign-in pages, `account/` behind `AccountShell`.
- `app/[locale]/admin/` is the protected staff area (plain Ant Design, no analytics,
  never cached): `(auth)/` for the signed-out pages, `(panel)/` for everything behind
  `AdminShell`.
- `proxy.ts` (Next 16's name for middleware) forwards `/api/v1/*` to the API, does locale
  routing and redirects admin requests without a session cookie to sign-in. After sign-in,
  only `safeAdminNext()` may turn `?next=` into a destination (no open redirects). Account
  pages do the same with `safeStoreNext()` (`lib/customer-paths.ts`).
- Run `next typegen` before `tsc` (the `typecheck` script does): `PageProps`,
  `LayoutProps` and typed routes come from it.

## Rendering

| Page type | Mode |
|---|---|
| Home, product, category, content pages | Rendered per request from cached API data (`WebCacheTag`), refreshed on demand by the API ([01 §7](../01-architecture.md#7-caching-and-rendering)) |
| Search and filtered listings | Same, but not cached on the web |
| Public tracking `/[locale]/track/[token]` | Dynamic SSR, `no-store`, `noindex` |
| Cart, checkout, account | SSR shell + client components |
| Admin | Dynamic, client-heavy |

- Prefer server components; add `"use client"` only where interaction or browser APIs are
  needed, as low in the tree as possible.
- Server components read public data with `serverFetch()` (`lib/api/server-fetch.ts`): pass
  `tags` to cache an answer. It returns null for 404, which pages turn into `notFound()`.
  Catalog reads live in `features/storefront/server.ts`.
- Don't add `loading.tsx` to public pages: streaming would answer 200 before `notFound()`.
- `@ant-design/icons` needs a client component.

## Listings

The URL is the state of a listing (`features/storefront/listing-params.ts`):
`?f_<attribute>=navy,red&f_volume=50-100&price=1000-5000&stock=1&sort=price_asc&page=2`, prices
in rupees. Anything invalid there is ignored, never an error. Filters are drawn from the
`facets` the API returns; no component knows an attribute by name.

## Data and state

- Client data fetching and mutations use RTK Query endpoints in `features/<domain>/`.
- Plain Redux slices only for UI state (theme, locale, cart drawer). Don't copy server
  data into slices.
- The Redux store is created per request (`makeStore()` in a client `StoreProvider`);
  never a module-level singleton.
- API types come from `packages/api-client` (generated; `Schema<'StaffDto'>`). Don't
  hand-write API response types. After changing a DTO, run `pnpm api-client:generate`
  and commit the result (CI fails when it's stale).
- Every endpoint goes through `baseApi` (`lib/api/base-api.ts`), whose base query
  (`lib/api/base-query.ts`) calls `/api/v1` same-origin, adds the CSRF header, refreshes
  once on 401 and retries, dispatches `sessionEnded` (staff) or `customerSessionEnded` when
  the session is gone (cart, checkout and order requests go on as a guest's instead), and turns
  every failure into an `ApiError` `{ status, code, details, requestId }`. Responses keep
  the envelope; endpoints unwrap `data` in `transformResponse`.
- Show API error messages by translating the error `code` (`errors.<CODE>`, via
  `useErrorText()` / `ApiErrorAlert`), never the server's message text. Show the
  `requestId` so staff can quote it.

## Prices and totals

- The web only **displays** amounts the API returns (quote, cart, order). It never
  computes totals, discounts or fees itself.
- The cart lives in the RTK Query cache (`features/cart/cart-api.ts`): every change answers
  with the whole cart, which replaces it. No optimistic totals.
- Checkout sends the total it shows as `expectedTotal`; on `TOTAL_CHANGED` it loads the new
  quote and lets the customer decide again. Change anything in the cart or the checkout form
  that affects the price, and the `Quote` tag must be invalidated or its arguments change.
- Format money and numbers only through `formatMoney()` / `formatNumber()` from
  `packages/shared`.

## Forms

- Formik + Yup for every form. Yup schemas live in `forms/` as factories that take the
  `validation` translator (`loginSchema(t)`) and import limits and regexes from
  `packages/shared`.
- Admin forms use `FormikForm` + `FormField` (`components/admin/formik-form.tsx`): Formik
  owns values and validation, Ant Design only lays out labels and errors. `FormField`
  passes `{ id, status, aria-invalid }` to the control.
- Store forms use `TextField`, `TextareaField`, `SelectField`, `CheckboxField` and, for an
  address, `PlaceFields` (`components/store/place-fields.tsx`)
  (`components/store/form-fields.tsx`) with `ErrorNotice` above them.
- After a customer signs in, call `useCustomerSignedIn()`. It empties the RTK Query cache,
  mutation results included: keep what the page still shows in component state.
- Server validation errors map back onto fields from `error.details` with
  `serverFieldErrors()` (`forms/server-errors.ts`), which translates the class-validator
  rule name (`isEmail` → `validation.email`), never the server's text.
- Times are typed in Pakistan time (`type="datetime-local"`) and converted with
  `businessDateTimeToIso()` and `isoToBusinessDateTime()`.
- Formik validates empty text as `undefined`: a schema must not call `.defined()` on it.
- Amounts and numbers use `MoneyField` (rupees as typed; send `parseRupeeInput()`) and
  `NumberField` (null while empty) from `components/admin/number-fields.tsx`.
- A form that shows data without the permission to change it: `<FormikForm disabled>`.
- A page whose sections save on their own (the product editor) gives each form
  `enableReinitialize`, so newer data that arrives with another save replaces the form's
  values instead of being overwritten by them.
- Requests with an `Idempotency-Key` keep the key while the same change is sent again
  (`lib/idempotency-key.ts`, `adjust-stock-modal.tsx`).
- Bilingual admin forms use `BilingualField` (EN and UR side by side, UR input `dir="rtl"`
  in the Urdu font). Show records with `localName()` (`features/catalog/localized.ts`),
  which falls back to English while the Urdu is missing.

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
- Component styles in a co-located `*.module.scss`. To override a property Ant Design
  sets on its own class, double the class (`.search.search`): same specificity, and AntD's
  CSS may load later.
- Stories use Storybook's CSF Next API: `import preview from '…/.storybook/preview'`,
  `const meta = preview.meta({ component, … })`, `export const X = meta.story({ … })`.
  The toolbar sets theme, locale and direction; set `parameters: { surface: 'admin' }` for
  admin components. Take story text from the messages (`useTranslations`), not literals.
  `pnpm --filter @storeapp/web storybook` (port 6006); CI runs `build-storybook`.

## Images

- Always `MediaImage` (`components/common/media-image.tsx`): `next/image` with a loader that
  picks our pre-generated renditions (160/480/960/1600). Set `sizes` correctly; `preload`
  (Next 16's name for `priority`) only for the main product image.
- Admin forms upload with `ImageUpload` and save the image's id.

## SEO and analytics

- Public pages build their metadata with `pageMetadata()` (`lib/seo/alternates.ts`): canonical,
  hreflang and Open Graph. Product pages add JSON-LD `Product` and breadcrumbs
  (`lib/seo/json-ld.tsx`; always render it with `JsonLd`, which escapes `<`). Search results and
  filtered listings are `noindex`. New kinds of public pages go into `app/sitemap.ts`.
- Analytics events go through `lib/analytics` (GA4 + Meta), only when IDs are set in
  settings, never on admin routes. `purchase` fires once per order.

## Errors

- Sentry is set up in `instrumentation.ts` / `instrumentation-client.ts` with the
  scrubbers in `lib/sentry/` (no cookies, no request bodies for sign-in and checkout,
  secrets and PII masked); don't add another error reporter.
- Use route `error.tsx` / `not-found.tsx` boundaries with translated copy.
