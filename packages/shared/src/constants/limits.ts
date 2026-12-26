/**
 * Validation limits shared by class-validator DTOs (api) and Yup schemas (web)
 * (CLAUDE.md rule 25). Never repeat these numbers in an app.
 */
export const Limits = {
  EMAIL_MAX: 254,
  PERSON_NAME_MAX: 120,
  /** NIST 800-63B: long passphrases allowed, no composition rules. */
  PASSWORD_MIN: 12,
  PASSWORD_MAX: 128,
  ROLE_CODE_MAX: 40,
  ROLE_NAME_MAX: 80,
  ROLE_DESCRIPTION_MAX: 500,
  /** Roles one staff user may hold. */
  STAFF_ROLES_MAX: 20,
  /** Opaque tokens from email links (base64url of 32 random bytes is 43 characters). */
  LINK_TOKEN_MAX: 128,
  PAGE_SIZE_DEFAULT: 20,
  PAGE_SIZE_MAX: 100,
  SEARCH_MAX: 100,
  AUDIT_PAGE_SIZE_DEFAULT: 50,
  AUDIT_PAGE_SIZE_MAX: 200,
  /** Rows in one audit CSV export; narrow the filters for more. */
  AUDIT_EXPORT_MAX_ROWS: 100_000,
} as const;

/** Categories and attributes (docs/02-data-model.md §4). */
export const CatalogLimits = {
  NAME_MAX: 120,
  SLUG_MAX: 100,
  /** Attribute and value codes (`Patterns.ATTRIBUTE_CODE`, `ATTRIBUTE_VALUE_CODE`). */
  CODE_MAX: 40,
  CATEGORY_DESCRIPTION_MAX: 2000,
  SEO_TITLE_MAX: 120,
  SEO_DESCRIPTION_MAX: 320,
  /** Levels in the category tree, top level included. */
  CATEGORY_LEVELS_MAX: 5,
  CATEGORY_SIBLINGS_MAX: 500,
  /** Attributes assigned directly to one category. */
  CATEGORY_ATTRIBUTES_MAX: 50,
  ATTRIBUTE_UNIT_MAX: 12,
  ATTRIBUTE_VALUES_MAX: 300,
  VALUE_LABEL_MAX: 80,
  NUMERIC_VALUE_MAX: 999_999,
  NUMERIC_VALUE_DECIMALS: 3,
  SORT_ORDER_MAX: 10_000,
} as const;

/** Products and variants (docs/02-data-model.md §4). Money values are paisa. */
export const ProductLimits = {
  NAME_MAX: 200,
  SHORT_DESCRIPTION_MAX: 300,
  DESCRIPTION_MAX: 10_000,
  /** Listing categories besides the primary one. */
  EXTRA_CATEGORIES_MAX: 10,
  AXES_MAX: 3,
  /** Combinations previewed or created at once, and variants of one product. */
  VARIANTS_MAX: 200,
  SKU_MAX: 64,
  /** Rs 100 million. */
  PRICE_MAX: 10_000_000_000,
  WEIGHT_GRAMS_MAX: 100_000,
  IMAGES_MAX: 20,
  VARIANT_IMAGES_MAX: 10,
  SPECIFICATIONS_MAX: 100,
  /** Values of one specification, e.g. several fragrance notes. */
  SPECIFICATION_VALUES_MAX: 20,
  SPECIFICATION_TEXT_MAX: 500,
} as const;

/** Public product listings and search (docs/05-api.md "Storefront"). */
export const StorefrontLimits = {
  PAGE_SIZE_DEFAULT: 24,
  PAGE_SIZE_MAX: 48,
  /** Pages past this are refused: nobody browses there, and deep offsets are slow. */
  PAGE_MAX: 500,
  /** Attributes filtered on at once, and values chosen for one of them. */
  FILTERS_MAX: 20,
  FILTER_VALUES_MAX: 50,
  /** Best matches kept for one search. */
  SEARCH_RESULTS_MAX: 1000,
  SUGGEST_MIN_CHARS: 2,
  SUGGEST_PRODUCTS: 6,
  SUGGEST_CATEGORIES: 4,
} as const;

/** Store settings (`PATCH /admin/settings/*`). Money values are paisa. */
export const SettingsLimits = {
  BRAND_NAME_MAX: 120,
  ADDRESS_MAX: 500,
  MONEY_MAX: Number.MAX_SAFE_INTEGER,
  MAX_DELIVERY_ATTEMPTS_MIN: 1,
  MAX_DELIVERY_ATTEMPTS_MAX: 10,
  COD_AUTO_CANCEL_HOURS_MAX: 24 * 30,
  RETURN_WINDOW_DAYS_MAX: 365,
  LOW_STOCK_MAX: 1_000_000,
  /** Online payment window and checkout stock reservation, in minutes. */
  TIMER_MINUTES_MIN: 5,
  TIMER_MINUTES_MAX: 24 * 60,
  SOCIAL_LINKS_MAX: 20,
  URL_MAX: 500,
} as const;

/** Staff sign-in and session rules (docs/01-architecture.md §5). */
export const StaffAuthRules = {
  /** Consecutive failed passwords before the account is locked. */
  MAX_FAILED_LOGINS: 5,
  LOCKOUT_MINUTES: 15,
  ACCESS_TOKEN_MINUTES: 15,
  /** Absolute session length; refresh tokens rotate within it. */
  SESSION_HOURS: 12,
  INVITE_LINK_HOURS: 72,
  PASSWORD_RESET_LINK_MINUTES: 60,
} as const;
