import { type Locale, type MessageChannel, type MessageEvent } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';
import { StaffUser } from '../../staff/entities/staff-user.entity';

/**
 * The text of one customer message in one language (docs/02-data-model.md §2). The seed
 * creates every row; SUPER_ADMIN edits them. Placeholders look like `{{code}}` and are
 * limited to those of the event (`MESSAGE_EVENTS`).
 */
@Entity('message_templates')
@Audited({ entityType: 'message_template' })
@Index('uq_message_templates_key', ['event', 'channel', 'locale'], { unique: true })
@Index('ix_message_templates_updated_by', ['updatedBy'])
@Check(
  'ck_message_templates_event',
  `"event" IN ('OTP', 'EMAIL_VERIFY', 'PASSWORD_RESET', 'ACCOUNT_EXISTS', 'ORDER_CONFIRMATION', 'ORDER_CANCELLED')`,
)
@Check('ck_message_templates_channel', `"channel" IN ('SMS', 'WHATSAPP', 'EMAIL')`)
@Check('ck_message_templates_locale', `"locale" IN ('en', 'ur')`)
@Check('ck_message_templates_subject', `("channel" = 'EMAIL') = ("subject" IS NOT NULL)`)
export class MessageTemplate {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_message_templates' })
  id!: string;

  @Column({ type: 'text' })
  event!: MessageEvent;

  @Column({ type: 'text' })
  channel!: MessageChannel;

  @Column({ type: 'text' })
  locale!: Locale;

  /** Emails only. */
  @Column({ type: 'text', nullable: true })
  subject!: string | null;

  /** Plain text. In emails an empty line starts a new paragraph. */
  @Column({ type: 'text' })
  body!: string;

  /** WhatsApp: the provider's id of the approved template (Twilio Content SID, `HX…`). */
  @Column({ name: 'provider_template_ref', type: 'text', nullable: true })
  providerTemplateRef!: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @VersionColumn({ default: 1 })
  version!: number;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'updated_by', foreignKeyConstraintName: 'fk_message_templates_updated_by' })
  editor?: StaffUser | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
