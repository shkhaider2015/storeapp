# 10 · Theme, typography, Claymorphism, SCSS and i18n

## 1. Where theme values live

```
store_settings.theme (DB, editable)  ──►  packages/shared/theme (type + schema + defaults)
        │
        ├─► apps/web/theme/antd-theme.ts  → Ant Design ConfigProvider tokens (light/dark algorithm)
        └─► apps/web/theme/css-vars.ts    → CSS custom properties  --sa-*  (both themes)
                                              │
                                              └─► SCSS partials read var(--sa-*) only
```

- One source of truth: the settings record. Seed values below are the defaults.
- Components never contain colours, fonts, radii or shadows: they use AntD tokens or
  `var(--sa-*)` through SCSS mixins. Lint rule (stylelint `color-no-hex` +
  `declaration-property-value-disallowed-list`) blocks hex values in SCSS; an ESLint rule
  blocks hex literals in TSX.
- Settings page offers **Primary: Sky Blue | Sunshine Yellow** and **Accent: Coral |
  Tangerine** presets plus custom values; the server validates contrast and warns
  (doesn't block) on failing pairs.

## 2. Palette and WCAG AA check

Contrast ratios computed with the WCAG 2.x formula. AA needs **4.5:1** for normal text,
**3:1** for large text (≥ 24 px, or ≥ 18.66 px bold) and for UI parts (borders of
inputs, focus rings, icons).

### Light (default)

| Token | Value | Check | Result |
|---|---|---|---|
| `background` | Crisp White `#FFFFFF` | — | — |
| `surface` (cards) | Very Light Cool Gray `#F7F9FC` | — | — |
| `text` | Navy `#1A2B4C` | 14.06 on white · 13.33 on surface | ✅ |
| `textMuted` (proposed) | `#5B6B85` | 5.40 on white · 5.12 on surface | ✅ |
| `primary` | Sky Blue `#2B8AE2` | white text on it **3.60** · as text on white **3.60** | ⚠️ large text / icons / UI only |
| `primaryStrong` (proposed) | `#1F6FBF` | white text on it 5.14 · as link on surface 4.87 | ✅ use for links, primary buttons, focus ring |
| `accent` | Coral `#FF5A5F` | **white text 3.05 ❌** · navy text 4.61 ✅ | ⚠️ |
| `accentStrong` (proposed) | `#D9363C` | white text 4.62 · hover `#C93338` 5.23 | ✅ CTA button background |
| `success` (proposed) | `#157A44` | 5.39 on white · 5.11 on surface | ✅ |
| `warning` (proposed) | `#F5A524` bg + navy text · text variant `#8A5A00` | 6.89 · 5.93 | ✅ |
| `error` (proposed) | `#C62828` | 5.62 on white · 5.33 on surface | ✅ |
| `border` (dividers, proposed) | `#D5DEEA` | 1.36 | decorative only (allowed) |
| `inputBorder` (proposed) | `#7D8DA8` | 3.36 on white | ✅ UI component ≥ 3:1 |

**Failures and fixes**

| Pair from the brief | Ratio | Fix (recommended first) |
|---|---|---|
| White label on Coral `#FF5A5F` ("Add to Cart") | 3.05 ❌ | **A)** Button background `accentStrong #D9363C` with white label (4.62) and keep `#FF5A5F` for badges, highlights and clay tints. **B)** Keep `#FF5A5F` with **navy** label (4.61) — brighter, but an unusual look for a CTA. |
| White label on Sky Blue `#2B8AE2` | 3.60 ❌ (normal text) | Primary buttons use `primaryStrong #1F6FBF` (5.14); `#2B8AE2` stays for large headings, icons, illustrations, hover glows. |
| Sky Blue text/links on white | 3.60 ❌ | Links use `#1F6FBF`. |
| White on Sunshine Yellow `#FFC83D` | 1.55 ❌ | Yellow always takes **navy** text (9.09). Yellow is never used as text on white (1.55); a "yellow-family" text colour, if needed, is `#8A6400` (5.38). If Yellow is chosen as primary, links and focus rings switch to navy/`#1F6FBF` because yellow fails 3:1 against white. |
| White on Tangerine `#FF7A00` | 2.61 ❌ | Navy label (5.38), or white on `#B85700` (4.77). |

### Dark (proposed, derived from the same brand colours)

| Token | Value | Check |
|---|---|---|
| `background` | `#0F1726` (deep navy) | — |
| `surface` | `#1A2436` | — |
| `text` | `#E8EEF7` | 15.38 on bg · 13.34 on surface ✅ |
| `textMuted` | `#9FB0C8` | 7.05 on surface ✅ |
| `primary` | `#5AA8F0` (lifted Sky Blue) | 7.08 on bg; button label `#0F1726` 7.08 ✅ |
| `accent` (CTA) | `#FF7A7E` (lifted Coral) | 6.18 on surface; button label `#0F1726` 7.12 ✅ |
| `success` | `#4CC38A` | 7.02 ✅ |
| `warning` | `#F5B942` | 8.82 ✅ |
| `error` | `#FF6B6B` | 5.61 ✅ |
| `border` | `#2E3B52` | decorative |
| `inputBorder` | `#6A7B9C` | 3.65 on surface ✅ |
| Yellow alt. | `#FFC83D` | 11.60 on bg ✅ |
| Tangerine alt. | `#FF8F2E` + label `#0F1726` | 7.87 ✅ |

In dark mode buttons use **dark labels on light-tinted fills**, so the CTA keeps its
coral energy without failing contrast.

## 3. Typography

| Role | Font | Weights | Notes |
|---|---|---|---|
| Headings (en) | **Poppins** | 500, 600, 700 | h1–h4, prices, buttons |
| Body & UI (en) | **Nunito** | 400, 600, 700 (variable font, one file) | descriptions, forms, admin |
| Urdu (everywhere) | **Noto Nastaliq Urdu** (decided) | 400, 700 | Used for storefront, admin, Urdu inputs in bilingual forms, emails and PDFs. Needs line-height ≈ 2.0 for body and 1.8 for headings, +1–2 px base size, and taller controls. |

- Loaded with `next/font/google` (self-hosted at build, `display: 'swap'`, only listed
  weights, `latin` subset for Poppins/Nunito, `arabic` subset for Urdu fonts).
- Exposed as CSS vars `--sa-font-heading`, `--sa-font-body` and as AntD `fontFamily`.
  When `locale = ur`, the `[lang="ur"]` rules swap both stacks to `--sa-font-urdu`, which
  puts **Nunito first for Latin text** (SKUs, brand names, emails, digits) and Nastaliq
  second for Urdu script. The order matters: Nunito's font files cover Latin scripts only,
  so Urdu falls through to Nastaliq, while the Nastaliq file has its own (serif-looking)
  Latin glyphs and would catch Latin text if it came first. The Nunito used there is a
  second `next/font` instance without the metric-adjusted fallback face (that face is
  local Arial, which has Arabic glyphs and would catch Urdu before Nastaliq).
- The Urdu font is large (Nastaliq Arabic subset ~240 KB woff2): `preload: false`, so the
  browser fetches it only when Urdu text renders (`/ur` pages, Urdu fields in bilingual
  admin forms). English pages don't load it: the language switch's "اردو" uses
  `--sa-font-latin`, a stack that `[lang="ur"]` never switches.
- **Nastaliq in dense admin UI** (decided: Nastaliq only). Nastaliq glyphs are tall and
  slope downward, so for `[lang="ur"]` and every `dir="rtl"` Urdu input we set: AntD
  `controlHeight` 44 (instead of 40), table row height +8 px, `line-height` ≥ 1.9 on
  inputs/selects/tags/table cells, and `overflow: visible` on input wrappers so
  descenders aren't clipped. Storybook includes a "Nastaliq stress" story
  (`Foundations/Nastaliq stress`: long words, mixed Urdu/Latin, numbers) for Input,
  Select, Table, Tag, Button and Clay components, checked with screenshot tests (built in
  Phase 4: the story; reviewed by hand so far, automated screenshot comparison still to
  do).
- Fallback stack for Urdu: Nunito (Latin), `"Noto Nastaliq Urdu"`, its metric-adjusted
  fallback (local Times New Roman, Arabic glyphs while the web font loads),
  `"Jameel Noori Nastaleeq", "Urdu Typesetting", serif`.

## 4. Claymorphism (customer-facing only)

Applies to the `(store)` route group: storefront, listings, product page, cart, checkout,
OTP, account, returns, tracking, content and customer auth pages.
**Admin and staff screens use plain Ant Design** (no clay mixins imported there; a lint
rule forbids importing `components/clay` from `app/[locale]/admin`).

### Tokens (generated into CSS vars from settings)

| Token | Light | Dark |
|---|---|---|
| `--sa-clay-radius-sm / md / lg / pill` | 12 / 20 / 28 / 999 px | same |
| `--sa-clay-shadow-1` (cards) | outer soft shadow from `text` at 12 % + white highlight + inset shade/highlight | outer shadow from black at 45 % + subtle `surface`-lighter highlight at 6 % |
| `--sa-clay-shadow-2` (raised: buttons, chips) | stronger outer, smaller blur | |
| `--sa-clay-shadow-pressed` (active, inputs) | inset only | inset only |
| `--sa-clay-tint-primary / accent / success` | 8–12 % mix of the colour into `surface` (pastel) | 14–18 % mix into `surface` |

Shadow colours and tints are computed from the tokens in `theme/css-vars.ts` when the
stylesheet is built (`rgb(r g b / a%)` and `#rrggbb` mixes, not CSS `color-mix()`, for
older Android browsers), so they follow the palette; no literal colours in SCSS.

### Mixins (`styles/_clay.scss`)

- `@include clay-surface($elevation: 1, $tint: none)` — cards, panels, product tiles.
- `@include clay-button($variant: primary|accent|neutral)` — puffy pill buttons; hover
  lifts 1–2 px, active switches to `shadow-pressed` and scales to 0.98.
- `@include clay-input` — **inset (pressed) look with a visible `inputBorder`** (≥ 3:1)
  so fields never look disabled; placeholder uses `textMuted`.
- `@include clay-chip`, `clay-badge`, `clay-icon-button`.
- `@include clay-focus` — 3 px solid `primaryStrong` outline + 2 px offset, always
  visible on keyboard focus (`:focus-visible`), never replaced by a shadow.

Layered over AntD: components get `className` hooks (`<Button className={s.cta}>`) plus a
nested `ConfigProvider` in the store layout that sets component tokens (radius, control
heights, button shadow none) so AntD's own styles don't fight the clay ones.

### Rules
- **RTL**: horizontal shadow offsets multiply by `--sa-dir` (`1` LTR, `-1` RTL), so light
  always appears to come from the reading-start side; radii use logical properties
  (`border-start-start-radius`).
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` removes transforms and
  transitions in all clay mixins.
- **Contrast** is checked on clay tints too: navy on coral tint `#FFF1F1` 12.79, muted on
  primary tint `#EEF4FC` 4.88 ✅.
- Disabled state is clearly different from inputs: flat, no shadow, 50 % opacity,
  `cursor: not-allowed`.
- Storybook: every clay component has stories under light/dark × LTR/RTL × en/ur.

## 5. SCSS conventions

- `*.module.scss` per component; shared partials in `src/styles/`:
  `_tokens.scss` (SCSS aliases to CSS vars, e.g. `$color-text: var(--sa-text)`),
  `_mixins.scss`, `_breakpoints.scss` (mobile-first: 480/768/1024/1280), `_clay.scss`,
  `_typography.scss`. `sassOptions.loadPaths` points at `src/styles`, so modules write
  `@use 'tokens' as *;` (and `clay`, `breakpoints`, …) explicitly; partials output no CSS.
- Overriding a property Ant Design sets on its own class: AntD's component CSS has the
  same specificity as a module class and may load later, so double the class
  (`.search.search { … }`) instead of using `!important`.
- No hex/rgb literals; only `var(--sa-*)` (lint-enforced).
- Logical properties only (`margin-inline-start`, `padding-inline`, `inset-inline-end`,
  `text-align: start`). Stylelint plugin flags `left`/`right` physical properties.

### How SCSS, CSS variables and Ant Design CSS-in-JS work together with SSR (no flicker)

1. **Theme and locale known on the server**: `theme` cookie (`light` default when absent)
   and the `[locale]` segment. The root layout renders
   `<html lang="ur" dir="rtl" data-theme="light">` on the server, so the first paint is
   already correct. We offer Light/Dark only (no "system" mode) to avoid a client-side
   guess **[ASSUMPTION]**.
2. **CSS variables**: the layout emits a `<style>` in `<head>` with `:root[data-theme=light]{--sa-*}`
   and `:root[data-theme=dark]{--sa-*}` generated from cached settings.
3. **Ant Design**: `@ant-design/nextjs-registry` (`AntdRegistry`) collects AntD's CSS-in-JS
   during SSR and inlines it in the HTML; `ConfigProvider` gets `theme` (tokens +
   `darkAlgorithm` when dark), `direction`, and `cssVar` mode so switching themes on the
   client only swaps variables.
4. **SCSS modules** are compiled at build time into static CSS that only references
   `var(--sa-*)`, so they are correct for any theme without re-rendering.
5. **Switching theme** on the client: set cookie, flip `data-theme`, update the Redux
   `ui.theme` slice → `ConfigProvider` algorithm. No reload, no flash.
6. Admin changes theme values → settings cache invalidated → the admin calls
   `POST /api/revalidate/settings`, which expires the web's cached settings (the `<style>`
   block is part of the layout). Per web instance; see [01 §7](01-architecture.md#7-caching-and-rendering).
7. Checked by `e2e/tests/ssr-no-flicker.spec.ts`: the page rendered with JavaScript off
   (server HTML only) must match the hydrated page pixel for pixel (≤ 0.2 % difference),
   for the store home and admin sign-in, light/dark × en/ur.

## 6. i18n

- **Library: `next-intl`** — App Router and server-component support, ICU messages
  (plurals, select), typed keys (`AppConfig` from `en.json`), locale routing in
  `proxy.ts` (Next 16's name for middleware).
- **URLs**: always prefixed — `/en/…` and `/ur/…`. `/` redirects to the `NEXT_LOCALE`
  cookie, else `Accept-Language`, else `/en` (default English). One ASCII slug per
  product/category shared by both languages (`/ur/p/cotton-shirt`) — Urdu slugs would be
  long percent-encoded URLs. **[ASSUMPTION]**
- **SEO**: `<link rel="alternate" hreflang="en-PK">`, `hreflang="ur-PK"`,
  `hreflang="x-default"` (→ `/en`); localized `<title>`, description, Open Graph and
  JSON-LD `Product` (name/description per language, `offers` with price, currency,
  availability); sitemap lists both locales with alternates.
- **Translation files**: `apps/web/src/i18n/messages/{en,ur}.json`, namespaced by feature.
  A unit test (`src/i18n/messages.spec.ts`) fails if keys or ICU arguments differ between
  languages, if an error code, permission or SLA status has no message, if Urdu uses
  Eastern digits, or if a phone number or URL in Urdu text isn't isolated (below). API
  error codes are translated on the web side (`errors.ORDER_NOT_EDITABLE`).
- **RTL**: `dir` on `<html>`, AntD `direction="rtl"`, logical CSS properties, directional
  icons (chevrons, arrows, progress) mirrored with a utility class, carousels reversed.
  SKUs, phone numbers, order numbers, prices and URLs are wrapped in `<bdi dir="ltr">`
  inside Urdu text so they don't scramble. Inside translation strings, where markup isn't
  available, use the isolate characters instead: `\u2066+923001234567\u2069` (otherwise
  the plus sign of `+92…` lands at the end).
- **Numbers and currency**: **Western digits (0–9) in both languages** (decided) — prices,
  quantities, phone numbers, order numbers, dates and SMS/email/PDF content. Intl
  formatters use the `latn` numbering system for Urdu (`ur-PK-u-nu-latn`) so the browser
  never switches to Urdu digits. Price format: en `Rs 1,250`, ur `1,250 روپے`
  (decided). All formatting goes through one `formatMoney()` / `formatNumber()`
  helper in `packages/shared`.
- **Dates**: Gregorian, Asia/Karachi, dayjs `ur` locale month names on Urdu pages.
- **Admin**: UI strings in both languages (staff preference, default English). Bilingual
  catalog forms show EN and UR side by side; UR inputs `dir="rtl"` with the Urdu font;
  publish is blocked by the API until required Urdu fields are filled; the product list
  has a "Missing Urdu" filter and badge.
- **Messages to customers** (SMS/WhatsApp/email/PDF) use the customer's preferred
  language (or the order's checkout language for guests).
