import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppConfig } from './core/config/app-config.service';
import { swaggerGate } from './core/swagger/swagger-gate';
import { setupSwagger, SWAGGER_PATH } from './core/swagger/setup-swagger';

export const API_PREFIX = 'api/v1';

/** HTTP setup shared by main.ts and the e2e tests. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX, { exclude: [SWAGGER_PATH, `${SWAGGER_PATH}-json`] });
  app.set('trust proxy', config.get('TRUST_PROXY_HOPS'));
  // Reads `filters[color]=navy` as an object; Express's default parser does not.
  app.set('query parser', 'extended');
  app.disable('x-powered-by');
  app.use(
    helmet({
      // Swagger UI runs an inline bootstrap script; JSON responses don't need a CSP.
      contentSecurityPolicy: config.get('SWAGGER_ENABLED') ? false : undefined,
    }),
  );
  app.use(cookieParser());
  app.enableShutdownHooks();
  if (config.get('SWAGGER_ENABLED')) {
    // Production: only signed-in SUPER_ADMIN users see the API docs (A20).
    if (config.isProduction)
      app.use([`/${SWAGGER_PATH}`, `/${SWAGGER_PATH}-json`], swaggerGate(app));
    setupSwagger(app);
  }
}
