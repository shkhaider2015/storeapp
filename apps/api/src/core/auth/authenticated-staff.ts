import { type Permission } from '@storeapp/shared';

/** The staff user behind an authenticated request. */
export interface AuthenticatedStaff {
  id: string;
  sessionId: string;
  roles: string[];
  permissions: Permission[];
  passwordChangeRequired: boolean;
}

declare module 'express' {
  interface Request {
    staff?: AuthenticatedStaff;
  }
}
