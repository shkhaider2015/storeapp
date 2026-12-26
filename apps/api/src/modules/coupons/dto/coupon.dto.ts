import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CouponLimits,
  CouponPaymentRestriction,
  CouponRedemptionStatus,
  CouponScope,
  CouponState,
  couponState,
  CouponType,
  Limits,
  maskPhone,
  normalizeCouponCode,
  Patterns,
} from '@storeapp/shared';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import {
  IdListField,
  IntField,
  MayBeOmitted,
  NullableInstantField,
  NullableTextField,
  VersionField,
} from '../../../core/http/fields';
import { PageQueryDto } from '../../../core/http/page-query.dto';
import { type CouponRedemption } from '../entities/coupon-redemption.entity';
import { type Coupon } from '../entities/coupon.entity';
import { type CouponView } from '../services/coupons.service';

const L = CouponLimits;
const VALUE = 'PERCENTAGE: basis points (1000 = 10 %). FIXED: paisa. FREE_SHIPPING: 0';

/** Codes are read in any case; the handler gets upper case. */
export const CouponCodeField = () =>
  applyDecorators(
    ApiProperty({ example: 'EID-2027', maxLength: L.CODE_MAX }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? normalizeCouponCode(value) : value,
    ),
    Matches(Patterns.COUPON_CODE, {
      message: 'code must be 3 to 30 letters, digits, hyphens or underscores',
    }),
  );

export class CouponScopeRecordDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;
}

export class CouponSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty({ type: String, nullable: true, description: 'For staff only' })
  description!: string | null;

  @ApiProperty({ enum: CouponType, enumName: 'CouponType' })
  type!: CouponType;

  @ApiProperty({ type: 'integer', description: VALUE })
  value!: number;

  @ApiProperty({ type: 'integer', nullable: true, description: 'Paisa' })
  maxDiscount!: number | null;

  @ApiProperty({ type: 'integer', nullable: true, description: 'Paisa' })
  minOrderValue!: number | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startsAt!: Date | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'The first moment it no longer works',
  })
  endsAt!: Date | null;

  @ApiProperty({ type: 'integer', nullable: true })
  usageLimitTotal!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  usageLimitPerCustomer!: number | null;

  @ApiProperty({ type: 'integer', description: 'Orders that used it and still count' })
  timesUsed!: number;

  @ApiProperty({ enum: CouponScope, enumName: 'CouponScope' })
  scope!: CouponScope;

  @ApiProperty()
  excludeSaleItems!: boolean;

  @ApiProperty({ enum: CouponPaymentRestriction, enumName: 'CouponPaymentRestriction' })
  paymentMethodRestriction!: CouponPaymentRestriction;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ enum: CouponState, enumName: 'CouponState' })
  state!: CouponState;

  @ApiProperty()
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

export class CouponDto extends CouponSummaryDto {
  @ApiProperty({ type: [CouponScopeRecordDto], description: 'Subcategories are included' })
  categories!: CouponScopeRecordDto[];

  @ApiProperty({ type: [CouponScopeRecordDto] })
  products!: CouponScopeRecordDto[];
}

export class CouponRedemptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  orderId!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Null for a guest' })
  customerId!: string | null;

  @ApiProperty({ example: '+92300***4567' })
  phoneMasked!: string;

  @ApiProperty({ type: 'integer', description: 'Paisa' })
  discountAmount!: number;

  @ApiProperty({ enum: CouponRedemptionStatus, enumName: 'CouponRedemptionStatus' })
  status!: CouponRedemptionStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reversedAt!: Date | null;
}

export function toCouponSummaryDto(c: Coupon): CouponSummaryDto {
  return {
    id: c.id,
    code: c.code,
    description: c.description,
    type: c.type,
    value: c.value,
    maxDiscount: c.maxDiscount,
    minOrderValue: c.minOrderValue,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    usageLimitTotal: c.usageLimitTotal,
    usageLimitPerCustomer: c.usageLimitPerCustomer,
    timesUsed: c.timesUsed,
    scope: c.scope,
    excludeSaleItems: c.excludeSaleItems,
    paymentMethodRestriction: c.paymentMethodRestriction,
    isActive: c.isActive,
    state: couponState(c, new Date()),
    version: c.version,
    createdAt: c.createdAt,
  };
}

export function toCouponDto({ coupon, categories, products }: CouponView): CouponDto {
  const named = ({ id, nameEn, nameUr }: CouponScopeRecordDto) => ({ id, nameEn, nameUr });
  return {
    ...toCouponSummaryDto(coupon),
    categories: categories.map(named),
    products: products.map(named),
  };
}

export function toCouponRedemptionDto(r: CouponRedemption): CouponRedemptionDto {
  return {
    id: r.id,
    orderId: r.orderId,
    customerId: r.customerId,
    phoneMasked: maskPhone(r.phoneE164),
    discountAmount: r.discountAmount,
    status: r.status,
    createdAt: r.createdAt,
    reversedAt: r.reversedAt,
  };
}

export class CouponListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ maxLength: Limits.SEARCH_MAX, description: 'Code or description' })
  @IsOptional()
  @IsString()
  @MaxLength(Limits.SEARCH_MAX)
  search?: string;

  @ApiPropertyOptional({ enum: CouponState, enumName: 'CouponState' })
  @IsOptional()
  @IsIn(Object.values(CouponState))
  state?: CouponState;
}

class CouponOptionsDto {
  @NullableTextField(L.DESCRIPTION_MAX, 'For staff only')
  description?: string | null;

  @IntField({
    min: 1,
    max: L.AMOUNT_MAX,
    optional: true,
    nullable: true,
    description: 'Paisa. PERCENTAGE only',
  })
  maxDiscount?: number | null;

  @IntField({
    min: 1,
    max: L.AMOUNT_MAX,
    optional: true,
    nullable: true,
    description: 'Paisa: the items of the whole cart, before the discount',
  })
  minOrderValue?: number | null;

  @NullableInstantField('Works from this moment')
  startsAt?: string | null;

  @NullableInstantField('The first moment it no longer works')
  endsAt?: string | null;

  @IntField({ min: 1, max: L.USAGE_LIMIT_MAX, optional: true, nullable: true })
  usageLimitTotal?: number | null;

  @IntField({ min: 1, max: L.USAGE_LIMIT_MAX, optional: true, nullable: true })
  usageLimitPerCustomer?: number | null;

  @IdListField(L.SCOPE_MAX, 'Scope CATEGORIES: these and their subcategories')
  categoryIds?: string[];

  @IdListField(L.SCOPE_MAX, 'Scope PRODUCTS')
  productIds?: string[];

  @ApiPropertyOptional({
    default: false,
    description: 'Leave out variants with a compare-at price',
  })
  @MayBeOmitted()
  @IsBoolean()
  excludeSaleItems?: boolean;

  @ApiPropertyOptional({ enum: CouponPaymentRestriction, enumName: 'CouponPaymentRestriction' })
  @MayBeOmitted()
  @IsIn(Object.values(CouponPaymentRestriction))
  paymentMethodRestriction?: CouponPaymentRestriction;

  @ApiPropertyOptional({ default: true })
  @MayBeOmitted()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCouponDto extends CouponOptionsDto {
  @CouponCodeField()
  code!: string;

  @ApiProperty({ enum: CouponType, enumName: 'CouponType' })
  @IsIn(Object.values(CouponType))
  type!: CouponType;

  @IntField({ min: 0, max: L.AMOUNT_MAX, description: VALUE })
  value!: number;

  @ApiProperty({ enum: CouponScope, enumName: 'CouponScope' })
  @IsIn(Object.values(CouponScope))
  scope!: CouponScope;
}

export class UpdateCouponDto extends CouponOptionsDto {
  @VersionField()
  version!: number;

  @IntField({ min: 0, max: L.AMOUNT_MAX, optional: true, description: VALUE })
  value?: number;

  @ApiPropertyOptional({ enum: CouponScope, enumName: 'CouponScope' })
  @MayBeOmitted()
  @IsIn(Object.values(CouponScope))
  scope?: CouponScope;
}
