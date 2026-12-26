/** The customer behind an authenticated request. */
export interface AuthenticatedCustomer {
  id: string;
  sessionId: string;
}

declare module 'express' {
  interface Request {
    customer?: AuthenticatedCustomer;
  }
}
