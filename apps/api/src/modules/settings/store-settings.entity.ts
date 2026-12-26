import { type Theme } from '@storeapp/shared';
import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { Audited } from '../../core/audit/audited.decorator';
import { bigintNumber } from '../../core/database/transformers';
import { Image } from '../media/entities/image.entity';
import { StaffUser } from '../staff/entities/staff-user.entity';

export const STORE_SETTINGS_ID = 1;

/** Social profile URLs keyed by network (facebook, instagram, tiktok, youtube, …). */
export type SocialLinks = Record<string, string>;
/** Minutes an order may stay in a status before the dashboard flags it as stuck. */
export type StageSlaMinutes = Record<string, number>;

/**
 * The one row of store configuration (docs/02-data-model.md §2). Rebranding is a change
 * to this row and seed data, never code (CLAUDE.md rule 2). Read it through
 * SettingsService, which caches it in Redis.
 */
@Entity('store_settings')
// updatedBy is left out of diffs: the audit entry records the actor.
@Audited({ entityType: 'store_settings', exclude: ['updatedBy'] })
@Index('ix_store_settings_updated_by', ['updatedBy'])
@Index('ix_store_settings_logo_image', ['logoImageId'])
@Index('ix_store_settings_logo_dark_image', ['logoDarkImageId'])
@Index('ix_store_settings_favicon_image', ['faviconImageId'])
@Check('ck_store_settings_singleton', `"id" = 1`)
@Check('ck_store_settings_currency_minor_units', `"currency_minor_units" BETWEEN 0 AND 3`)
@Check(
  'ck_store_settings_money',
  `"default_shipping_fee" >= 0 AND "cod_fee" >= 0 AND ("free_shipping_threshold" IS NULL OR "free_shipping_threshold" >= 0) AND ("cod_max_order_value" IS NULL OR "cod_max_order_value" > 0)`,
)
@Check(
  'ck_store_settings_counts',
  `"cod_auto_cancel_hours" > 0 AND "return_window_days" >= 0 AND "max_delivery_attempts" > 0 AND "low_stock_default" >= 0 AND "online_payment_window_minutes" > 0 AND "checkout_reservation_minutes" > 0`,
)
export class StoreSettings {
  @PrimaryColumn({ type: 'smallint', primaryKeyConstraintName: 'pk_store_settings' })
  id!: number;

  @Column({ name: 'brand_name_en', type: 'text' })
  brandNameEn!: string;

  @Column({ name: 'brand_name_ur', type: 'text' })
  brandNameUr!: string;

  @Column({ name: 'logo_image_id', type: 'uuid', nullable: true })
  logoImageId!: string | null;

  @ManyToOne(() => Image, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'logo_image_id', foreignKeyConstraintName: 'fk_store_settings_logo_image' })
  logoImage?: Image | null;

  @Column({ name: 'logo_dark_image_id', type: 'uuid', nullable: true })
  logoDarkImageId!: string | null;

  @ManyToOne(() => Image, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'logo_dark_image_id',
    foreignKeyConstraintName: 'fk_store_settings_logo_dark_image',
  })
  logoDarkImage?: Image | null;

  @Column({ name: 'favicon_image_id', type: 'uuid', nullable: true })
  faviconImageId!: string | null;

  @ManyToOne(() => Image, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'favicon_image_id',
    foreignKeyConstraintName: 'fk_store_settings_favicon_image',
  })
  faviconImage?: Image | null;

  @Column({ name: 'currency_code', type: 'char', length: 3, default: 'PKR' })
  currencyCode!: string;

  @Column({ name: 'currency_minor_units', type: 'smallint', default: 2 })
  currencyMinorUnits!: number;

  @Column({ name: 'default_locale', type: 'text', default: 'en' })
  defaultLocale!: string;

  @Column({ name: 'contact_email', type: 'text', nullable: true })
  contactEmail!: string | null;

  @Column({ name: 'contact_phone_e164', type: 'text', nullable: true })
  contactPhoneE164!: string | null;

  @Column({ name: 'whatsapp_e164', type: 'text', nullable: true })
  whatsappE164!: string | null;

  /** Printed on invoices. */
  @Column({ name: 'address_en', type: 'text', nullable: true })
  addressEn!: string | null;

  @Column({ name: 'address_ur', type: 'text', nullable: true })
  addressUr!: string | null;

  /** Validated by themeSchema from packages/shared on every write. */
  @Column({ type: 'jsonb' })
  theme!: Theme;

  @Column({ name: 'social_links', type: 'jsonb', default: () => `'{}'` })
  socialLinks!: SocialLinks;

  // --- Operational (ADMIN-editable) ---

  /** Paisa. Used for cities without a shipping zone. */
  @Column({ name: 'default_shipping_fee', type: 'bigint', transformer: bigintNumber })
  defaultShippingFee!: number;

  /** Paisa; null disables free shipping. */
  @Column({
    name: 'free_shipping_threshold',
    type: 'bigint',
    nullable: true,
    transformer: bigintNumber,
  })
  freeShippingThreshold!: number | null;

  @Column({ name: 'cod_enabled', type: 'boolean', default: true })
  codEnabled!: boolean;

  /** Paisa; 0 = no COD fee. */
  @Column({ name: 'cod_fee', type: 'bigint', default: 0, transformer: bigintNumber })
  codFee!: number;

  /** Paisa; null = no limit. */
  @Column({
    name: 'cod_max_order_value',
    type: 'bigint',
    nullable: true,
    transformer: bigintNumber,
  })
  codMaxOrderValue!: number | null;

  @Column({ name: 'cod_auto_cancel_hours', type: 'int', default: 72 })
  codAutoCancelHours!: number;

  /** Paisa: a first COD order above this looks risky (docs/11-workflows.md §3); null = off. */
  @Column({
    name: 'cod_review_order_value',
    type: 'bigint',
    nullable: true,
    transformer: bigintNumber,
  })
  codReviewOrderValue!: number | null;

  @Column({ name: 'return_window_days', type: 'int', default: 7 })
  returnWindowDays!: number;

  @Column({ name: 'max_delivery_attempts', type: 'int', default: 3 })
  maxDeliveryAttempts!: number;

  @Column({ name: 'low_stock_default', type: 'int', default: 5 })
  lowStockDefault!: number;

  @Column({ name: 'stage_sla_minutes', type: 'jsonb', default: () => `'{}'` })
  stageSlaMinutes!: StageSlaMinutes;

  // --- SUPER_ADMIN-only ---

  @Column({ name: 'order_number_prefix', type: 'text', default: 'ORD' })
  orderNumberPrefix!: string;

  @Column({ name: 'online_payment_window_minutes', type: 'int', default: 30 })
  onlinePaymentWindowMinutes!: number;

  @Column({ name: 'checkout_reservation_minutes', type: 'int', default: 15 })
  checkoutReservationMinutes!: number;

  /** Empty = disabled. */
  @Column({ name: 'ga4_measurement_id', type: 'text', nullable: true })
  ga4MeasurementId!: string | null;

  @Column({ name: 'meta_pixel_id', type: 'text', nullable: true })
  metaPixelId!: string | null;

  @VersionColumn({ type: 'int' })
  version!: number;

  /** The staff user who saved last; null for seeds and system changes. */
  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'updated_by', foreignKeyConstraintName: 'fk_store_settings_updated_by' })
  updater?: StaffUser | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
