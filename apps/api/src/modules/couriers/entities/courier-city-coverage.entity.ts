import { type CoverageOverride } from '@storeapp/shared';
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
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';
import { City } from '../../geography/entities/city.entity';
import { StaffUser } from '../../staff/entities/staff-user.entity';
import { Courier } from './courier.entity';

/**
 * Whether a courier delivers to one of our cities: from its own list (synced daily) and from
 * staff, whose override wins (`serviceability()` in packages/shared). Sync writes are not
 * audited; overrides are.
 */
@Entity('courier_city_coverage')
@Audited({
  entityType: 'courier_city_coverage',
  exclude: [
    'courierCityCode',
    'courierCityName',
    'apiServiceable',
    'apiCodAvailable',
    'lastSyncedAt',
  ],
})
@Index('uq_courier_city_coverage', ['courierId', 'cityId'], { unique: true })
@Index('ix_courier_city_coverage_city', ['cityId'])
@Index('ix_courier_city_coverage_override_by', ['overrideBy'])
@Check('ck_courier_city_coverage_override', `"admin_override" IN ('ALLOW', 'BLOCK')`)
@Check(
  'ck_courier_city_coverage_override_set',
  `("admin_override" IS NULL) = ("override_at" IS NULL)`,
)
export class CourierCityCoverage {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_courier_city_coverage' })
  id!: string;

  @Column({ name: 'courier_id', type: 'uuid' })
  courierId!: string;

  @ManyToOne(() => Courier, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'courier_id', foreignKeyConstraintName: 'fk_courier_city_coverage_courier' })
  courier?: Courier;

  @Column({ name: 'city_id', type: 'uuid' })
  cityId!: string;

  @ManyToOne(() => City, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'city_id', foreignKeyConstraintName: 'fk_courier_city_coverage_city' })
  city?: City;

  /** As the courier calls the city: bookings send these. */
  @Column({ name: 'courier_city_code', type: 'text', nullable: true })
  courierCityCode!: string | null;

  @Column({ name: 'courier_city_name', type: 'text', nullable: true })
  courierCityName!: string | null;

  /** On the courier's list at the last sync. */
  @Column({ name: 'api_serviceable', type: 'boolean', default: false })
  apiServiceable!: boolean;

  @Column({ name: 'api_cod_available', type: 'boolean', default: false })
  apiCodAvailable!: boolean;

  @Column({ name: 'admin_override', type: 'text', nullable: true })
  adminOverride!: CoverageOverride | null;

  @Column({ name: 'override_reason', type: 'text', nullable: true })
  overrideReason!: string | null;

  @Column({ name: 'override_by', type: 'uuid', nullable: true })
  overrideBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'override_by',
    foreignKeyConstraintName: 'fk_courier_city_coverage_override_by',
  })
  overrider?: StaffUser | null;

  @Column({ name: 'override_at', type: 'timestamptz', nullable: true })
  overrideAt!: Date | null;

  @Column({ name: 'last_synced_at', type: 'timestamptz', nullable: true })
  lastSyncedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
