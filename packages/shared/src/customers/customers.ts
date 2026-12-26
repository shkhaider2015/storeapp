/** Customer sign-in and session rules (docs/01-architecture.md §5). */
export const CustomerAuthRules = {
  /** Consecutive failed passwords before password sign-in is locked (codes still work). */
  MAX_FAILED_LOGINS: 5,
  LOCKOUT_MINUTES: 15,
  /** Absolute session length; refresh tokens rotate within it. */
  SESSION_DAYS: 30,
  EMAIL_VERIFY_LINK_HOURS: 24,
  PASSWORD_RESET_LINK_MINUTES: 60,
} as const;

/** One-time codes sent to a phone (docs/11-workflows.md §3). */
export const OtpRules = {
  LENGTH: 6,
  TTL_MINUTES: 5,
  /** Wrong codes before the code stops working. */
  MAX_ATTEMPTS: 5,
  /** Wait between two codes to one phone. */
  RESEND_SECONDS: 60,
  MAX_PER_PHONE_PER_HOUR: 5,
  MAX_PER_IP_PER_HOUR: 20,
} as const;

/** Saved delivery addresses. */
export const AddressLimits = {
  LABEL_MAX: 40,
  AREA_MAX: 120,
  LINE_MAX: 200,
  LANDMARK_MAX: 120,
  PER_CUSTOMER_MAX: 20,
} as const;
