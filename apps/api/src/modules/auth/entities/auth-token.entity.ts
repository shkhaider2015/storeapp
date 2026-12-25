import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';
import { uuidv7 } from '../../../core/database/uuid';

export const AuthTokenSubject = { STAFF: 'STAFF', CUSTOMER: 'CUSTOMER' } as const;
export type AuthTokenSubject = (typeof AuthTokenSubject)[keyof typeof AuthTokenSubject];

export const AuthTokenPurpose = {
  STAFF_INVITE: 'STAFF_INVITE',
  PASSWORD_RESET: 'PASSWORD_RESET',
  EMAIL_VERIFY: 'EMAIL_VERIFY',
} as const;
export type AuthTokenPurpose = (typeof AuthTokenPurpose)[keyof typeof AuthTokenPurpose];

/**
 * Single-use email link tokens (docs/02-data-model.md §6). Only the SHA-256 of the
 * token is stored; the token itself exists only in the email.
 */
@Entity('auth_tokens')
@Index('uq_auth_tokens_token_hash', ['tokenHash'], { unique: true })
@Index('ix_auth_tokens_subject', ['subjectType', 'subjectId', 'purpose'])
@Check('ck_auth_tokens_subject_type', `"subject_type" IN ('STAFF', 'CUSTOMER')`)
@Check('ck_auth_tokens_purpose', `"purpose" IN ('STAFF_INVITE', 'PASSWORD_RESET', 'EMAIL_VERIFY')`)
export class AuthToken {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_auth_tokens' })
  id!: string;

  @Column({ name: 'subject_type', type: 'text' })
  subjectType!: AuthTokenSubject;

  @Column({ name: 'subject_id', type: 'uuid' })
  subjectId!: string;

  @Column({ type: 'text' })
  purpose!: AuthTokenPurpose;

  /** Hex SHA-256 of the token. */
  @Column({ name: 'token_hash', type: 'text' })
  tokenHash!: string;

  /** The email address being verified (EMAIL_VERIFY); null otherwise. */
  @Column({ type: 'text', nullable: true })
  target!: string | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
