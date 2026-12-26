import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { StaffAuthRules } from '@storeapp/shared';
import { AppConfig } from '../config/app-config.service';
import { Audience, JWT_ISSUER } from './auth.constants';

/** Claims of an access token (docs/01-architecture.md §5). */
export interface AccessClaims {
  /** User id. */
  sub: string;
  aud: Audience;
  /** Session id: the token stops working when the session is revoked. */
  sid: string;
  /** Staff perms_version when issued: the token stops working when it changes. 0 for customers. */
  pv: number;
  exp: number;
}

export const ACCESS_TOKEN_TTL_MS = StaffAuthRules.ACCESS_TOKEN_MINUTES * 60_000;

/** Short-lived JWT access tokens (HS256), one audience per identity type. */
@Injectable()
export class AccessTokenService {
  private readonly secret: string;

  constructor(
    private readonly jwt: JwtService,
    config: AppConfig,
  ) {
    this.secret = config.get('JWT_ACCESS_SECRET');
  }

  sign(claims: { sub: string; aud: Audience; sid: string; pv: number }): {
    token: string;
    expiresAt: Date;
  } {
    const token = this.jwt.sign(
      { sid: claims.sid, pv: claims.pv },
      {
        secret: this.secret,
        algorithm: 'HS256',
        subject: claims.sub,
        audience: claims.aud,
        issuer: JWT_ISSUER,
        expiresIn: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
      },
    );
    return { token, expiresAt: new Date(Date.now() + ACCESS_TOKEN_TTL_MS) };
  }

  /** The claims of a valid token for `aud`, or null (bad signature, expired, other audience). */
  verify(token: string, aud: Audience): AccessClaims | null {
    try {
      const claims = this.jwt.verify<AccessClaims>(token, {
        secret: this.secret,
        algorithms: ['HS256'],
        audience: aud,
        issuer: JWT_ISSUER,
      });
      if (typeof claims.sub !== 'string' || typeof claims.sid !== 'string') return null;
      if (!Number.isInteger(claims.pv)) return null;
      return claims;
    } catch {
      return null;
    }
  }
}
