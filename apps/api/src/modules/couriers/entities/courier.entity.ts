import { type CourierCode } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';

/**
 * A courier we can send parcels with (docs/02-data-model.md §7). Credentials are env vars and
 * what its API can do is declared by its `CourierProvider`; this row is what staff switch.
 */
@Entity('couriers')
@Audited({ entityType: 'courier' })
@Index('uq_couriers_code', ['code'], { unique: true })
@Check('ck_couriers_code', `"code" IN ('MOCK', 'POSTEX', 'TCS')`)
export class Courier {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_couriers' })
  id!: string;

  @Column({ type: 'text' })
  code!: CourierCode;

  @Column({ type: 'text' })
  name!: string;

  /** Switched on by SUPER_ADMIN. It is offered only when its provider is configured too. */
  @Column({ name: 'is_active', type: 'boolean', default: false })
  isActive!: boolean;

  /** `https://…/{trackingNumber}`, for links in messages and on the tracking page. */
  @Column({ name: 'tracking_url_template', type: 'text', nullable: true })
  trackingUrlTemplate!: string | null;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder!: number;

  @VersionColumn()
  version!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
