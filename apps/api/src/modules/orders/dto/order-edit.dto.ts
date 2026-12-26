import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AddressLimits,
  BalanceChoice,
  CouponDecision,
  CourierAction,
  ErrorCode,
  Limits,
  OrderAdminLimits,
  OrderBalanceAction,
  OrderEditPart,
  Patterns,
} from '@storeapp/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import {
  IntField,
  MayBeOmitted,
  NullableEmailField,
  NullableTextField,
  PkMobileField,
  TextField,
  VersionField,
} from '../../../core/http/fields';
import { CartOptionDto } from '../../cart/dto/cart.dto';
import { CourierOptionDto, toCourierOptionDto } from '../../couriers/dto/courier.dto';
import { type EditPlan, type Totals } from '../services/order-edit.service';

/** Money in an edit: paisa, at most what an order can hold. */
const MONEY_MAX = 1_000_000_000_00;

export class EditContactDto {
  @TextField(Limits.PERSON_NAME_MAX, { optional: true })
  name?: string;

  @PkMobileField({ optional: true })
  phone?: string;

  @NullableEmailField('Null removes it')
  email?: string | null;
}

export class EditRecipientDto {
  @TextField(Limits.PERSON_NAME_MAX, { optional: true })
  fullName?: string;

  @PkMobileField({ optional: true })
  phone?: string;
}

export class EditAddressDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @MayBeOmitted()
  @IsUUID()
  cityId?: string;

  @NullableTextField(AddressLimits.AREA_MAX)
  area?: string | null;

  @TextField(AddressLimits.LINE_MAX, { optional: true })
  addressLine1?: string;

  @NullableTextField(AddressLimits.LINE_MAX)
  addressLine2?: string | null;

  @NullableTextField(AddressLimits.LANDMARK_MAX)
  landmark?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '54000' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @Matches(Patterns.POSTAL_CODE)
  postalCode?: string | null;
}

/** `itemId` with a new quantity (0 removes the line), or a `variantId` to add: one of the two. */
export class EditLineDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'A line of the order' })
  @MayBeOmitted()
  @IsUUID()
  itemId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'A variant to add' })
  @MayBeOmitted()
  @IsUUID()
  variantId?: string;

  @IntField({ min: 0, max: OrderAdminLimits.LINE_QUANTITY_MAX })
  quantity!: number;
}

/** What to change; everything left out stays as it is. */
export class OrderEditRequestDto {
  @ApiPropertyOptional({ type: EditContactDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => EditContactDto)
  contact?: EditContactDto;

  @ApiPropertyOptional({ type: EditRecipientDto, description: 'Whoever is at the door' })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => EditRecipientDto)
  recipient?: EditRecipientDto;

  @ApiPropertyOptional({ type: EditAddressDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => EditAddressDto)
  address?: EditAddressDto;

  @ApiPropertyOptional({ type: [EditLineDto], maxItems: OrderAdminLimits.LINES_MAX })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(OrderAdminLimits.LINES_MAX)
  @ValidateNested({ each: true })
  @Type(() => EditLineDto)
  lines?: EditLineDto[];

  @IntField({
    min: 0,
    max: MONEY_MAX,
    optional: true,
    nullable: true,
    description: 'Paisa, before a free-shipping coupon; null = the rate of the city again',
  })
  shippingFee?: number | null;

  @IntField({
    min: 0,
    max: MONEY_MAX,
    optional: true,
    description: 'Paisa off, after the coupon (orders.edit_discount); 0 = none',
  })
  manualDiscount?: number;

  @ApiPropertyOptional({
    enum: CouponDecision,
    enumName: 'CouponDecision',
    description:
      'KEEP: the discount stays although the order is below the coupon minimum. REMOVE: the ' +
      'coupon goes (orders.edit_discount, unless the minimum is not met any more).',
  })
  @IsOptional()
  @IsIn(Object.values(CouponDecision))
  couponDecision?: CouponDecision;

  @ApiPropertyOptional({
    enum: BalanceChoice,
    enumName: 'BalanceChoice',
    description: 'Required when a paid order now costs more',
  })
  @IsOptional()
  @IsIn(Object.values(BalanceChoice))
  balanceChoice?: BalanceChoice;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'When the new city is not served by the courier chosen at confirmation',
  })
  @IsOptional()
  @IsUUID()
  courierId?: string;
}

export class EditOrderDto extends OrderEditRequestDto {
  @VersionField()
  version!: number;

  @TextField(OrderAdminLimits.REASON_MAX)
  reason!: string;
}

export class EditTotalsDto {
  @ApiProperty({ type: 'integer' }) subtotal!: number;
  @ApiProperty({ type: 'integer' }) discountTotal!: number;
  @ApiProperty({ type: 'integer', description: 'Part of discountTotal' }) manualDiscount!: number;
  @ApiProperty({ type: 'integer' }) shippingFee!: number;
  @ApiProperty({ type: 'integer' }) codFee!: number;
  @ApiProperty({ type: 'integer' }) total!: number;
}

export class EditPreviewLineDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Null: a new line' })
  itemId!: string | null;

  @ApiProperty({ format: 'uuid' })
  variantId!: string;

  @ApiProperty()
  sku!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty()
  nameUr!: string;

  @ApiProperty({ type: [CartOptionDto] })
  options!: CartOptionDto[];

  @ApiProperty({ type: 'integer' })
  unitPrice!: number;

  @ApiProperty({ type: 'integer' })
  quantityBefore!: number;

  @ApiProperty({ type: 'integer' })
  quantity!: number;

  @ApiProperty({ type: 'integer' })
  subtotal!: number;

  @ApiProperty({ type: 'integer' })
  discount!: number;

  @ApiProperty({ type: 'integer' })
  total!: number;

  @ApiProperty({ enum: [ErrorCode.INSUFFICIENT_STOCK], nullable: true })
  problem!: typeof ErrorCode.INSUFFICIENT_STOCK | null;
}

export class EditBalanceDto {
  @ApiProperty({ enum: OrderBalanceAction, enumName: 'OrderBalanceAction' })
  action!: OrderBalanceAction;

  @ApiProperty({ type: 'integer', description: 'To refund, to collect, or the new COD amount' })
  amount!: number;
}

/** What the edit would do; nothing is written. */
export class OrderEditPreviewDto {
  @ApiProperty({ enum: OrderEditPart, enumName: 'OrderEditPart', isArray: true })
  parts!: OrderEditPart[];

  @ApiProperty({ description: 'The order goes back to CONFIRMED, to be picked again' })
  restart!: boolean;

  @ApiProperty({ enum: CourierAction, enumName: 'CourierAction' })
  courierAction!: CourierAction;

  @ApiProperty({ type: [EditPreviewLineDto], description: 'Every line, removed ones too' })
  lines!: EditPreviewLineDto[];

  @ApiProperty({ type: EditTotalsDto })
  before!: EditTotalsDto;

  @ApiProperty({ type: EditTotalsDto })
  after!: EditTotalsDto;

  @ApiProperty({ type: String, nullable: true })
  couponCode!: string | null;

  @ApiProperty()
  couponRemoved!: boolean;

  @ApiProperty({ type: String, nullable: true, description: 'Why the coupon takes nothing off' })
  couponProblem!: string | null;

  @ApiProperty({ description: 'Send couponDecision: below the coupon minimum now' })
  couponDecisionRequired!: boolean;

  @ApiProperty({ type: EditBalanceDto })
  balance!: EditBalanceDto;

  @ApiProperty({ description: 'Send balanceChoice: a paid order now costs more' })
  balanceChoiceRequired!: boolean;

  @ApiProperty({ description: 'Send courierId: the chosen courier does not serve the new city' })
  courierRequired!: boolean;

  @ApiProperty({ type: [CourierOptionDto], description: 'For the new city, when it changed' })
  courierOptions!: CourierOptionDto[];
}

const totals = (t: Totals): EditTotalsDto => ({ ...t });

export function toOrderEditPreviewDto(plan: EditPlan): OrderEditPreviewDto {
  return {
    parts: plan.parts,
    restart: plan.restart,
    courierAction: plan.courierAction,
    lines: plan.lines.map((line) => ({
      itemId: line.itemId,
      variantId: line.variantId,
      sku: line.sku,
      nameEn: line.nameEn,
      nameUr: line.nameUr,
      options: line.options,
      unitPrice: line.unitPrice,
      quantityBefore: line.quantityBefore,
      quantity: line.quantity,
      subtotal: line.subtotal,
      discount: line.discount,
      total: line.total,
      problem: line.problem,
    })),
    before: totals(plan.before),
    after: totals(plan.after),
    couponCode: plan.couponCode,
    couponRemoved: plan.couponRemoved,
    couponProblem: plan.couponProblem,
    couponDecisionRequired: plan.couponDecisionRequired,
    balance: plan.balance,
    balanceChoiceRequired: plan.balanceChoiceRequired,
    courierRequired: plan.courierRequired,
    courierOptions: plan.courierOptions.map(toCourierOptionDto),
  };
}
