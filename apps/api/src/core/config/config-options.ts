import { type ConfigModuleOptions } from '@nestjs/config';
import { parseEnv } from './env.schema';

/**
 * An empty line of an env file (`TWILIO_STATUS_CALLBACK_URL=`) is unset. parseEnv drops it, and
 * ConfigService would then answer with what process.env holds: ''. Kept here as undefined, so
 * ConfigService answers that.
 */
export function withBlanksUnset(
  raw: Record<string, unknown>,
  env: Record<string, unknown>,
): Record<string, unknown> {
  const blanks = Object.keys(raw).filter((key) => raw[key] === '' && !(key in env));
  return { ...Object.fromEntries(blanks.map((key) => [key, undefined])), ...env };
}

export const CONFIG_OPTIONS: ConfigModuleOptions = {
  // Env files are loaded by Node (--env-file-if-exists), not by Nest.
  ignoreEnvFile: true,
  cache: true,
  validate: (raw) => withBlanksUnset(raw, parseEnv(raw as NodeJS.ProcessEnv)),
};
