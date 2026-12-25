import { type ValidationT } from './validation';

/** A validation translator for tests: the key, plus its values when there are any. */
export const testT = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as ValidationT;
