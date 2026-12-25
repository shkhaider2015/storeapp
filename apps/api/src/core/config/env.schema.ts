import { z } from 'zod';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

/**
 * Environment variables for the api and worker processes, validated at boot
 * (CLAUDE.md rule 10). Every new variable goes here and into apps/api/.env.example.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    API_PORT: z.coerce.number().int().positive().default(3001),
    WORKER_PORT: z.coerce.number().int().positive().default(3002),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    /** Proxy hops in front of the API (the Next.js rewrite counts as one). 0 = use the socket address. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

    // Runtime database role (DML only)
    DB_HOST: z.string().min(1),
    DB_PORT: z.coerce.number().int().positive().default(5432),
    DB_NAME: z.string().min(1),
    DB_USER: z.string().min(1),
    DB_PASSWORD: z.string().min(1),
    DB_POOL_SIZE: z.coerce.number().int().positive().default(10),
    // Schema owner, used only by the migration CLI
    DB_MIGRATION_USER: z.string().min(1).optional(),
    DB_MIGRATION_PASSWORD: z.string().min(1).optional(),

    REDIS_URL: z.url({ protocol: /^rediss?$/ }),

    SWAGGER_ENABLED: bool.optional(),
    THROTTLE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(120),
    /** Stricter limit on sign-in, password reset and invite routes (per IP and route). */
    AUTH_THROTTLE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
    AUTH_THROTTLE_LIMIT: z.coerce.number().int().positive().default(10),

    SENTRY_DSN: z.url().optional(),
    SENTRY_ENVIRONMENT: z.string().min(1).optional(),
    SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),
    /** Release identifier, normally the git SHA set by CI/deploy. */
    APP_RELEASE: z.string().min(1).optional(),

    // Sessions (docs/01-architecture.md §5)
    /** HMAC secret for access tokens (JWT, HS256). At least 32 characters. */
    JWT_ACCESS_SECRET: z.string().min(32),
    /** Secure flag on auth cookies. Defaults to on outside development and test. */
    COOKIE_SECURE: bool.optional(),
    /** Public web origin, used in links sent by email. */
    WEB_BASE_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),

    // Email (docs/conventions/integrations.md)
    EMAIL_PROVIDER: z.enum(['smtp', 'mock']).optional(),
    EMAIL_FROM: z.string().min(3).default('Storeapp <no-reply@storeapp.local>'),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_SECURE: bool.default(false),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),

    // First SUPER_ADMIN, created by `pnpm db:seed` when no account has the role yet
    SEED_SUPERADMIN_EMAIL: z.email().optional(),
    SEED_SUPERADMIN_NAME: z.string().min(1).default('Super Admin'),
    /** Temporary password; the account must change it at first sign-in. */
    SEED_SUPERADMIN_PASSWORD: z.string().min(12).optional(),
  })
  .transform((env) => ({
    ...env,
    // Swagger UI is public outside production (A20); in production only SUPER_ADMIN sees it.
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
    SENTRY_ENVIRONMENT: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
    COOKIE_SECURE: env.COOKIE_SECURE ?? !['development', 'test'].includes(env.NODE_ENV),
    // Tests never send real email; development defaults to Mailpit over SMTP.
    EMAIL_PROVIDER: env.EMAIL_PROVIDER ?? (env.NODE_ENV === 'test' ? 'mock' : 'smtp'),
  }))
  .superRefine((env, ctx) => {
    if (env.EMAIL_PROVIDER === 'mock' && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_PROVIDER'],
        message: 'mock is not allowed in production',
      });
    }
    if (Boolean(env.SEED_SUPERADMIN_EMAIL) !== Boolean(env.SEED_SUPERADMIN_PASSWORD)) {
      ctx.addIssue({
        code: 'custom',
        path: ['SEED_SUPERADMIN_PASSWORD'],
        message: 'Set SEED_SUPERADMIN_EMAIL and SEED_SUPERADMIN_PASSWORD together',
      });
    }
  });

export type Env = z.output<typeof envSchema>;

/** Empty strings in .env files mean "not set". */
function withoutEmpty(raw: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    Object.entries(raw).filter((e): e is [string, string] => e[1] !== undefined && e[1] !== ''),
  );
}

export class EnvValidationError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid environment configuration:\n  - ${issues.join('\n  - ')}`);
    this.name = 'EnvValidationError';
  }
}

/** Validates process.env. Error messages name variables, never their values. */
export function parseEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(withoutEmpty(raw));
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }
  return result.data;
}
