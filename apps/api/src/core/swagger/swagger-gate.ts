import type { INestApplication } from '@nestjs/common';
import { ErrorCode, SystemRole } from '@storeapp/shared';
import type { NextFunction, Request, Response } from 'express';
import { StaffCookie } from '../auth/auth.constants';
import { StaffAuthGuard } from '../auth/staff-auth.guard';
import { resolveRequestId } from '../context/request-id';
import { DomainError } from '../http/domain-error';

/**
 * Express middleware for the Swagger UI and JSON in production: only a signed-in
 * SUPER_ADMIN gets through (docs/01-architecture.md §4).
 */
export function swaggerGate(app: INestApplication) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const guard = app.get(StaffAuthGuard);
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    guard
      .authenticate(cookies[StaffCookie.ACCESS])
      .then((staff) => {
        if (staff.roles.includes(SystemRole.SUPER_ADMIN) && !staff.passwordChangeRequired) {
          next();
          return;
        }
        deny(req, res, 403, ErrorCode.FORBIDDEN, 'Not allowed');
      })
      .catch((err: unknown) => {
        if (err instanceof DomainError) deny(req, res, err.status, err.code, err.message);
        else next(err);
      });
  };
}

function deny(req: Request, res: Response, status: number, code: string, message: string): void {
  res.status(status).json({ error: { code, message, requestId: resolveRequestId(req, res) } });
}
