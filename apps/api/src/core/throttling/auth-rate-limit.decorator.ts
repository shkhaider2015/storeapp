import { SetMetadata } from '@nestjs/common';

export const AUTH_RATE_LIMIT = 'throttle:auth';

/**
 * Applies the strict `auth` limit (AUTH_THROTTLE_LIMIT requests per
 * AUTH_THROTTLE_TTL_SECONDS per IP and route) on top of the default one: sign-in,
 * password reset, invite and coupon routes (whatever can be guessed). Account lockout guards each account separately.
 */
export const AuthRateLimit = () => SetMetadata(AUTH_RATE_LIMIT, true);
