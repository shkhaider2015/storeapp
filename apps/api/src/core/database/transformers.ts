import type { ValueTransformer } from 'typeorm';

/**
 * bigint columns (money in paisa, CLAUDE.md rule 3) as JS numbers. pg returns bigint
 * as a string; values beyond Number.MAX_SAFE_INTEGER (≈ 90 trillion rupees) are
 * rejected instead of silently losing precision.
 */
export const bigintNumber: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null): number | null => {
    if (value === null || value === undefined) return value;
    const n = Number(value);
    if (!Number.isSafeInteger(n)) throw new Error(`bigint value out of safe range: ${value}`);
    return n;
  },
};

/** numeric columns with a small, fixed scale (never money) as JS numbers; pg returns strings. */
export const numericNumber: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null): number | null =>
    value === null || value === undefined ? value : Number(value),
};
