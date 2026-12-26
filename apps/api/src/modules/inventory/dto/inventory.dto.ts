import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ActorType,
  InventoryLimits,
  InventoryMovementType,
  InventoryReferenceType,
  Limits,
  MANUAL_MOVEMENT_TYPES,
  type ManualMovementType,
  ProductStatus,
  StockLevel,
  VariantStatus,
} from '@storeapp/shared';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  NotEquals,
} from 'class-validator';
import { TextField } from '../../../core/http/fields';
import { PageQueryDto } from '../../../core/http/page-query.dto';

export class InventoryListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Part of a SKU, barcode or product name' })
  @IsOptional()
  @IsString()
  @MaxLength(Limits.SEARCH_MAX)
  search?: string;

  @ApiPropertyOptional({ enum: Object.values(StockLevel) })
  @IsOptional()
  @IsIn(Object.values(StockLevel))
  level?: StockLevel;
}

export class InventoryProductDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

  @ApiProperty({ enum: Object.values(ProductStatus) })
  status!: ProductStatus;
}

export class InventoryValueDto {
  @ApiProperty({ example: 'Navy' })
  labelEn!: string;

  @ApiProperty({ type: String, nullable: true })
  labelUr!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'ml' })
  unit!: string | null;
}

export class InventoryItemDto {
  @ApiProperty({ format: 'uuid' })
  variantId!: string;

  @ApiProperty({ example: 'LINEN-KURTA-NAVY-M' })
  sku!: string;

  @ApiProperty({ type: String, nullable: true })
  barcode!: string | null;

  @ApiProperty({ enum: Object.values(VariantStatus) })
  variantStatus!: VariantStatus;

  @ApiProperty({ type: InventoryProductDto })
  product!: InventoryProductDto;

  @ApiProperty({ type: [InventoryValueDto], description: 'Its options, e.g. Navy and M' })
  values!: InventoryValueDto[];

  @ApiProperty({ description: 'Quantity that can be sold' })
  stock!: number;

  @ApiProperty({ description: 'Sold, but not with the courier yet' })
  committed!: number;

  @ApiProperty({ description: 'On the shelf: `stock` + `committed`' })
  onHand!: number;

  @ApiProperty({ description: 'Its own low-stock level, or the store default' })
  lowStockThreshold!: number;

  @ApiProperty({ enum: Object.values(StockLevel) })
  level!: StockLevel;
}

export class MovementListQueryDto {
  @ApiPropertyOptional({ description: 'meta.nextCursor of the previous page' })
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  @MaxLength(18)
  cursor?: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: Limits.PAGE_SIZE_MAX,
    default: Limits.PAGE_SIZE_DEFAULT,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Limits.PAGE_SIZE_MAX)
  limit: number = Limits.PAGE_SIZE_DEFAULT;
}

export class InventoryMovementDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: Object.values(InventoryMovementType) })
  type!: InventoryMovementType;

  @ApiProperty({ description: 'Negative = out' })
  quantityDelta!: number;

  @ApiProperty({ description: 'Stock right after this movement' })
  stockAfter!: number;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty({ enum: Object.values(InventoryReferenceType), nullable: true })
  referenceType!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  referenceId!: string | null;

  @ApiProperty({ enum: Object.values(ActorType) })
  actorType!: ActorType;

  @ApiProperty({ type: String, nullable: true, description: 'Name, for staff' })
  actorName!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class AdjustStockDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  variantId!: string;

  @ApiProperty({
    minimum: -InventoryLimits.QUANTITY_MAX,
    maximum: InventoryLimits.QUANTITY_MAX,
    description: 'Units to add, or to remove when negative. A write-off must be negative',
  })
  @IsInt()
  @NotEquals(0)
  @Min(-InventoryLimits.QUANTITY_MAX)
  @Max(InventoryLimits.QUANTITY_MAX)
  delta!: number;

  @ApiProperty({ enum: MANUAL_MOVEMENT_TYPES })
  @IsIn(MANUAL_MOVEMENT_TYPES)
  type!: ManualMovementType;

  @TextField(InventoryLimits.REASON_MAX)
  reason!: string;
}
