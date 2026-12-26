import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { IncomingMessage } from 'node:http';
import { AppConfig } from '../config/app-config.service';
import { resolveRequestId } from '../context/request-id';
import { scrubUrl } from './scrub-url';

/** Header values that must never reach logs (CLAUDE.md rule 16). */
const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'req.headers["idempotency-key"]',
  'res.headers["set-cookie"]',
];

const QUIET_ROUTES = [
  '/api/v1/health/live',
  '/api/v1/health/ready',
  '/health/live',
  '/health/ready',
];

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL'),
          genReqId: (req, res) => resolveRequestId(req, res),
          // The id only (never email, phone or name); set by AuthGuard.
          customProps: (
            req: IncomingMessage & { staff?: { id: string }; customer?: { id: string } },
          ) => {
            if (req.staff) return { userId: req.staff.id };
            return req.customer ? { customerId: req.customer.id } : {};
          },
          redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
          serializers: {
            req: (req: IncomingMessage & { id?: string }) => ({
              id: req.id,
              method: req.method,
              url: scrubUrl(req.url),
            }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
          },
          autoLogging: {
            ignore: (req: IncomingMessage) => QUIET_ROUTES.includes(req.url?.split('?')[0] ?? ''),
          },
          transport:
            config.get('NODE_ENV') === 'development'
              ? {
                  target: 'pino-pretty',
                  options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' },
                }
              : undefined,
        },
      }),
    }),
  ],
})
export class LoggingModule {}
