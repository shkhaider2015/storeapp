/** Regular expressions shared by API DTOs and web forms (CLAUDE.md rule 25). */
export const Patterns = {
  /** Any E.164 number: `+` then 8–15 digits. */
  E164: /^\+[1-9]\d{7,14}$/,
  /** One-time codes (`OtpRules.LENGTH` digits). */
  OTP_CODE: /^\d{6}$/,
  /** Pakistani postal codes. */
  POSTAL_CODE: /^\d{5}$/,
  /** Role codes: upper snake case, e.g. `WAREHOUSE_LEAD`. */
  ROLE_CODE: /^[A-Z][A-Z0-9_]{1,39}$/,
  /** Tokens from email links: base64url. */
  LINK_TOKEN: /^[A-Za-z0-9_-]{20,128}$/,
  /** `ORD-2026-000123` (`formatOrderNumber()`). */
  ORDER_NUMBER: /^[A-Z0-9]{1,10}-\d{4}-\d{6,9}$/,
  /** Prefix of order numbers, e.g. `ORD`. */
  ORDER_NUMBER_PREFIX: /^[A-Z0-9]{1,10}$/,
  GA4_MEASUREMENT_ID: /^G-[A-Z0-9]{4,20}$/,
  META_PIXEL_ID: /^\d{5,20}$/,
  /** Category and product slugs: ASCII, shared by both languages. */
  SLUG: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  /** Attribute codes, used in filter URLs: lower snake case, e.g. `bottle_type`. */
  ATTRIBUTE_CODE: /^[a-z][a-z0-9_]{0,39}$/,
  /** Attribute value codes, e.g. `xl`, `navy-blue`, `2_5`. */
  ATTRIBUTE_VALUE_CODE: /^[a-z0-9][a-z0-9_-]{0,39}$/,
  /** Upper-case letters and digits, with single `-`, `_`, `.` or `/` between them. */
  SKU: /^[A-Z0-9]+(?:[-_./][A-Z0-9]+)*$/,
  /** EAN, UPC and Code 128 style barcodes. */
  BARCODE: /^[A-Za-z0-9-]{4,48}$/,
  /** Coupon codes, 3 to 30 characters, in upper case: `EID-2027`. */
  COUPON_CODE: /^[A-Z0-9][A-Z0-9_-]{1,28}[A-Z0-9]$/,
  HEX_COLOR: /^#[0-9a-fA-F]{6}$/,
  /** Keys of `socialLinks`, e.g. `instagram`. */
  SOCIAL_NETWORK: /^[a-z][a-z0-9_]{0,29}$/,
} as const;
