import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, IsNull, MoreThan } from 'typeorm';
import { randomToken, sha256 } from '../../../core/auth/auth.constants';
import {
  AuthToken,
  type AuthTokenPurpose,
  type AuthTokenSubject,
} from '../entities/auth-token.entity';

export type LinkToken = Pick<AuthToken, 'subjectId' | 'target'>;

/**
 * Single-use tokens for email links (invites, password resets, email verification).
 * Only the SHA-256 is stored. Issuing a new token voids the subject's unused tokens of
 * the same purpose, so only the latest emailed link works.
 */
@Injectable()
export class LinkTokenService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async issue(
    input: {
      subjectType: AuthTokenSubject;
      subjectId: string;
      purpose: AuthTokenPurpose;
      ttlMs: number;
      /** The email address being verified. */
      target?: string;
    },
    manager: EntityManager = this.dataSource.manager,
  ): Promise<string> {
    const token = randomToken();
    await manager.update(
      AuthToken,
      {
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        purpose: input.purpose,
        usedAt: IsNull(),
      },
      { usedAt: () => 'now()' },
    );
    await manager.save(
      manager.create(AuthToken, {
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        purpose: input.purpose,
        tokenHash: sha256(token),
        target: input.target ?? null,
        expiresAt: new Date(Date.now() + input.ttlMs),
        usedAt: null,
      }),
    );
    return token;
  }

  /** What an unused token is for, without using it up. */
  async find(
    token: string,
    subjectType: AuthTokenSubject,
    purpose: AuthTokenPurpose,
  ): Promise<LinkToken | null> {
    return this.dataSource.manager.findOne(AuthToken, {
      select: { subjectId: true, target: true },
      where: {
        tokenHash: sha256(token),
        subjectType,
        purpose,
        usedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
    });
  }

  /**
   * Marks the token used and returns what it was for, or null when it is unknown,
   * expired, already used or for another purpose. Atomic: one use only.
   */
  async consume(
    token: string,
    subjectType: AuthTokenSubject,
    purpose: AuthTokenPurpose,
  ): Promise<LinkToken | null> {
    const [rows] = (await this.dataSource.query(
      `UPDATE auth_tokens SET used_at = now()
        WHERE token_hash = $1 AND subject_type = $2 AND purpose = $3
          AND used_at IS NULL AND expires_at > now()
    RETURNING subject_id, target`,
      [sha256(token), subjectType, purpose],
    )) as [{ subject_id: string; target: string | null }[], number];
    return rows[0] ? { subjectId: rows[0].subject_id, target: rows[0].target } : null;
  }
}
