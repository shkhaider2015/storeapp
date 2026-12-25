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
