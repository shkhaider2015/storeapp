// Imported first by main.ts and worker.ts so Sentry can instrument modules as they load.
import { parseEnv } from '../config/env.schema';
import { initSentry } from './init-sentry';

initSentry(parseEnv());
