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

    SENTRY_DSN: z.url().optional(),
    SENTRY_ENVIRONMENT: z.string().min(1).optional(),
    SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),
    /** Release identifier, normally the git SHA set by CI/deploy. */
    APP_RELEASE: z.string().min(1).optional(),
  })
  .transform((env) => ({
    ...env,
    // Swagger UI is public outside production (A20); production gets staff auth in Phase 3.
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
    SENTRY_ENVIRONMENT: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
  }));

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
