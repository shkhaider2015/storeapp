import { Patterns } from '@storeapp/shared';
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

    /**
     * Shared with the web app: marks its server-side reads (no per-IP limit) and our calls
     * to its cache refresh route. Without it, cached pages only expire by time.
     */
    INTERNAL_API_SECRET: z.string().min(32).optional(),
    /** Origin of every web instance, separated by commas. Defaults to WEB_BASE_URL. */
    WEB_REVALIDATE_URLS: z
      .string()
      .transform((list) => list.split(',').map((url) => url.trim()))
      .pipe(z.array(z.url({ protocol: /^https?$/ })))
      .optional(),

    // Email (docs/conventions/integrations.md)
    EMAIL_PROVIDER: z.enum(['ses', 'smtp', 'mock']).optional(),
    EMAIL_FROM: z.string().min(3).default('Storeapp <no-reply@storeapp.local>'),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_SECURE: bool.default(false),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),

    /** Amazon SES (EMAIL_PROVIDER=ses). Without the two keys the server's IAM role is used. */
    SES_REGION: z.string().min(1).default('us-east-1'),
    SES_ACCESS_KEY_ID: z.string().min(1).optional(),
    SES_SECRET_ACCESS_KEY: z.string().min(1).optional(),

    // SMS and WhatsApp (docs/07-integrations.md §3). Without credentials they are "not configured".
    MESSAGING_PROVIDER: z.enum(['twilio', 'mailbox', 'mock']).optional(),
    TWILIO_ACCOUNT_SID: z
      .string()
      .regex(/^AC[0-9a-f]{32}$/i)
      .optional(),
    /** Signs in to the API and verifies the signature of status callbacks. */
    TWILIO_AUTH_TOKEN: z.string().min(1).optional(),
    /** Sender of SMS: a number, short code or sender ID, or else a messaging service. */
    TWILIO_SMS_FROM: z.string().min(1).optional(),
    TWILIO_MESSAGING_SERVICE_SID: z
      .string()
      .regex(/^MG[0-9a-f]{32}$/i)
      .optional(),
    /** WhatsApp sender in E.164. Without it there is no WhatsApp fallback. */
    TWILIO_WHATSAPP_FROM: z.string().regex(Patterns.E164).optional(),
    /** Where Twilio reports deliveries. Defaults to the webhook route under WEB_BASE_URL. */
    TWILIO_STATUS_CALLBACK_URL: z.url({ protocol: /^https$/ }).optional(),

    // Online payment (docs/07-integrations.md §1). Rapid has no credentials yet: "not configured".
    PAYMENT_PROVIDER: z.enum(['rapid', 'mock']).optional(),

    // Couriers (docs/07-integrations.md §2). PostEx and TCS have no credentials yet: "not configured".
    /** The mock courier, for development and tests. Never in production. */
    MOCK_COURIER: bool.optional(),

    // Invoices and packing slips (docs/01-architecture.md). The worker renders them with Chromium.
    PDF_RENDERER: z.enum(['chromium', 'mock']).optional(),
    /** An installed browser instead of Playwright's own, e.g. `chrome`. */
    PDF_BROWSER_CHANNEL: z.string().min(1).optional(),
    /** Or the path of one. */
    PDF_BROWSER_PATH: z.string().min(1).optional(),

    // Object storage (docs/07-integrations.md §8). Without credentials uploads are "not configured".
    STORAGE_PROVIDER: z.enum(['s3', 'mock']).optional(),
    /** S3-compatible endpoint; leave empty for AWS S3. */
    S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
    S3_REGION: z.string().min(1).default('us-east-1'),
    /** Bucket in the path instead of the host name; SeaweedFS and most self-hosted servers need it. */
    S3_FORCE_PATH_STYLE: bool.default(false),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    S3_BUCKET_PUBLIC: z.string().min(3).default('public-media'),
    S3_BUCKET_PRIVATE: z.string().min(3).default('private'),
    /** Where browsers load the public bucket from: the CDN, or the bucket itself. */
    S3_PUBLIC_BASE_URL: z.url({ protocol: /^https?$/ }).optional(),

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
    WEB_REVALIDATE_URLS: env.WEB_REVALIDATE_URLS ?? [env.WEB_BASE_URL],
    // Tests never send real email; development defaults to Mailpit over SMTP.
    EMAIL_PROVIDER: env.EMAIL_PROVIDER ?? (env.NODE_ENV === 'test' ? 'mock' : 'smtp'),
    // Development reads its text messages in Mailpit.
    MESSAGING_PROVIDER:
      env.MESSAGING_PROVIDER ??
      ({ test: 'mock', development: 'mailbox' } as Record<string, 'mock' | 'mailbox'>)[
        env.NODE_ENV
      ] ??
      'twilio',
    PAYMENT_PROVIDER:
      env.PAYMENT_PROVIDER ??
      (['development', 'test'].includes(env.NODE_ENV) ? ('mock' as const) : ('rapid' as const)),
    STORAGE_PROVIDER: env.STORAGE_PROVIDER ?? (env.NODE_ENV === 'test' ? 'mock' : 's3'),
    PDF_RENDERER: env.PDF_RENDERER ?? (env.NODE_ENV === 'test' ? 'mock' : 'chromium'),
    MOCK_COURIER: env.MOCK_COURIER ?? ['development', 'test'].includes(env.NODE_ENV),
  }))
  .superRefine((env, ctx) => {
    for (const name of [
      'EMAIL_PROVIDER',
      'MESSAGING_PROVIDER',
      'PAYMENT_PROVIDER',
      'STORAGE_PROVIDER',
      'PDF_RENDERER',
    ] as const) {
      const provider = env[name];
      if (['mock', 'mailbox'].includes(provider) && env.NODE_ENV === 'production') {
        ctx.addIssue({
          code: 'custom',
          path: [name],
          message: `${provider} is not allowed in production`,
        });
      }
    }
    if (env.MOCK_COURIER && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['MOCK_COURIER'],
        message: 'The mock courier is not allowed in production',
      });
    }
    const together = [
      ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN'],
      ['SES_ACCESS_KEY_ID', 'SES_SECRET_ACCESS_KEY'],
    ] as const;
    for (const [first, second] of together) {
      if (Boolean(env[first]) !== Boolean(env[second])) {
        ctx.addIssue({
          code: 'custom',
          path: [second],
          message: `Set ${first} and ${second} together`,
        });
      }
    }
    const s3 = [env.S3_ACCESS_KEY_ID, env.S3_SECRET_ACCESS_KEY, env.S3_PUBLIC_BASE_URL];
    if (s3.some(Boolean) && !s3.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_ACCESS_KEY_ID'],
        message: 'Set S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and S3_PUBLIC_BASE_URL together',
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
