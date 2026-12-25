# i18n and theming conventions

Design background: [10-theme-i18n-ui.md](../10-theme-i18n-ui.md).

## Theme tokens

- The single source of theme values is `store_settings.theme`, typed and defaulted in
  `packages/shared/theme`.
- `apps/web/theme/antd-theme.ts` maps tokens to Ant Design `ConfigProvider`;
  `apps/web/theme/css-vars.ts` maps them to `--sa-*` CSS variables for both themes.
- SCSS reads only `var(--sa-*)` through `styles/_tokens.scss`. SCSS never defines its
  own palette.
- **No hex/rgb literals** in SCSS or TSX (stylelint and ESLint enforce it). If a colour
  is missing, add a token; don't hard-code it.
- Accepted palette decisions: CTA buttons use `accentStrong #D9363C` with white labels;
  primary buttons and links use `primaryStrong #1F6FBF`; Sky Blue + Coral are the seeded
  primary/accent. Any new text/background pair must pass WCAG AA (4.5:1 text, 3:1 large
  text and UI parts).

## Light/dark and SSR

- Light and Dark only, default Light. The `theme` cookie decides it on the server;
  `<html lang dir data-theme>` is rendered server-side so the first paint is correct.
- AntD styles go through `@ant-design/nextjs-registry` with `cssVar` mode. Switching theme
  sets the cookie, flips `data-theme` and updates the `ui.theme` slice; no reload.

## SCSS

- `*.module.scss` per component; shared partials `_tokens`, `_mixins`, `_breakpoints`,
  `_clay`, `_typography` (they output no CSS on their own).
- Breakpoints are mobile-first: 480 / 768 / 1024 / 1280.
- **Logical properties only**: `margin-inline-start`, `padding-inline`, `inset-inline-end`,
  `text-align: start`, `border-start-start-radius`. No `left`/`right` (lint-enforced).
- Directional icons (chevrons, arrows) get the mirror utility class in RTL.

## Claymorphism

- Only on customer-facing `(store)` screens. Admin and staff screens use plain AntD.
- Use the mixins from `_clay.scss` (`clay-surface`, `clay-button`, `clay-input`,
  `clay-chip`, `clay-badge`, `clay-icon-button`, `clay-focus`); no one-off clay styles.
- Horizontal shadow offsets multiply by `--sa-dir` so they mirror in RTL.
- Every clay mixin removes transforms/transitions under `prefers-reduced-motion: reduce`.
- Inputs keep a visible `inputBorder` (≥ 3:1) and a 3 px `:focus-visible` outline; a
  disabled control must look clearly different from an empty one.

## Typography

- Fonts load with `next/font` (`theme/fonts.ts`) and are exposed as `--sa-font-heading`
  / `--sa-font-body` (switched to `--sa-font-urdu` under `[lang="ur"]`), `--sa-font-latin`
  (never switched; for a short Urdu label on English pages, so they don't download
  Nastaliq), `--sa-font-mono` and AntD `fontFamily`. Never name a font in a component.
- English: Poppins (500/600/700) for headings, Nunito (400/600/700) for body and UI.
- Urdu: **Noto Nastaliq Urdu everywhere** (400/700). Under `[lang="ur"]` and on RTL Urdu
  inputs: line-height ≥ 1.9, control height 44, taller table rows, no clipping of
  descenders. New text components go into the `Foundations/Nastaliq stress` story.
  Latin text inside Urdu renders in Nunito (see doc 10 §3 for why the order matters).

## Translations

- Library: `next-intl`. Messages in `apps/web/src/i18n/messages/{en,ur}.json`, namespaced
  by feature. Add every new key to **both** files in the same change, with the same ICU
  arguments (`src/i18n/messages.spec.ts` fails otherwise). Keys are typed: a key that
  isn't in `en.json` doesn't compile.
- No literal UI strings in components, including `aria-label`, placeholders, titles and
  toasts.
- API error codes are translated under `errors.<CODE>`.
- SMS, WhatsApp, email and PDF content comes from bilingual templates; the customer's
  preferred language (or the order's checkout language for guests) picks one.

## Numbers, money and dates

- **Western digits (0–9) in both languages.** Intl formatters use `ur-PK-u-nu-latn`.
- Money format: en `Rs 1,250`, ur `1,250 روپے`, always through `formatMoney()`.
- Dates: Gregorian, Asia/Karachi, dayjs `ur` locale for month names on Urdu pages.
- Wrap SKUs, phone numbers, order numbers, prices and URLs inside Urdu text in
  `<bdi dir="ltr">`. Inside a translation string, use `\u2066…\u2069` (left-to-right
  isolate) around examples like `+923001234567` and `https://`.

## URLs and SEO

- Always locale-prefixed: `/en/…`, `/ur/…`; `/` redirects by cookie, then
  `Accept-Language`, then `/en`.
- One ASCII slug per product/category for both languages.
- hreflang `en-PK`, `ur-PK` and `x-default`; sitemap lists both locales.

## Bilingual catalog content

- Admin forms show EN and UR side by side.
- Drafts may miss Urdu; publishing requires all required Urdu fields, enforced by the API.
- Order item snapshots store names and variant attributes in both languages.
- Non-text values (SKU, numbers, units, colour hex values) are not translated.
