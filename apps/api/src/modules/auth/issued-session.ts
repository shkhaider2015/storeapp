/** A new or refreshed session, on its way to the cookies. */
export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: Date;
  sessionExpiresAt: Date;
}

/** The part the web app may see: when to refresh, and when to sign in again. */
export function sessionExpiry(session: IssuedSession) {
  return { accessExpiresAt: session.accessExpiresAt, sessionExpiresAt: session.sessionExpiresAt };
}
