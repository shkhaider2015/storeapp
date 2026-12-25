import { type ActorType, type InventoryMovementType } from '@storeapp/shared';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ProductVariant } from '../../catalog/entities/product-variant.entity';

/**
 * The stock ledger (docs/02-data-model.md §5): one row per stock change, written by
 * InventoryService in the same transaction. Append-only: the app role cannot UPDATE or
 * DELETE, and a trigger rejects it.
 */
@Entity('inventory_movements')
// By id, not time: a variant's movements are written while its row is locked, so ids are
// in the order they happened, also within one transaction.
@Index('ix_inventory_movements_variant', ['variantId', 'id'])
@Index('ix_inventory_movements_reference', ['referenceType', 'referenceId'])
@Check(
  'ck_inventory_movements_type',
  `"type" IN ('INITIAL', 'IMPORT', 'SALE', 'CANCELLATION_RELEASE', 'ORDER_EDIT', 'RETURN_RESTOCK', 'DAMAGED_WRITE_OFF', 'MANUAL_ADJUSTMENT', 'EXCHANGE_OUT')`,
)
@Check('ck_inventory_movements_delta', `"quantity_delta" <> 0`)
@Check('ck_inventory_movements_stock_after', `"stock_after" >= 0`)
@Check(
  'ck_inventory_movements_reason',
  `"type" NOT IN ('MANUAL_ADJUSTMENT', 'DAMAGED_WRITE_OFF') OR "reason" IS NOT NULL`,
)
@Check(
  'ck_inventory_movements_reference',
  `("reference_type" IS NULL) = ("reference_id" IS NULL) AND "reference_type" IN ('ORDER', 'RETURN', 'IMPORT_JOB')`,
)
@Check(
  'ck_inventory_movements_actor_type',
  `"actor_type" IN ('STAFF', 'CUSTOMER', 'SYSTEM', 'WEBHOOK', 'JOB')`,
)
export class InventoryMovement {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'pk_inventory_movements',
  })
  id!: string;

  @Column({ name: 'variant_id', type: 'uuid' })
  variantId!: string;

  @ManyToOne(() => ProductVariant, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'variant_id', foreignKeyConstraintName: 'fk_inventory_movements_variant' })
  variant?: ProductVariant;

  @Column({ type: 'text' })
  type!: InventoryMovementType;

  /** Negative = out. */
  @Column({ name: 'quantity_delta', type: 'integer' })
  quantityDelta!: number;

  /** The variant's stock right after this movement. */
  @Column({ name: 'stock_after', type: 'integer' })
  stockAfter!: number;

  @Column({ type: 'text', nullable: true })
  reason!: string | null;

  @Column({ name: 'reference_type', type: 'text', nullable: true })
  referenceType!: string | null;

  @Column({ name: 'reference_id', type: 'uuid', nullable: true })
  referenceId!: string | null;

  @Column({ name: 'actor_type', type: 'text' })
  actorType!: ActorType;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
