import { ApiProperty } from '@nestjs/swagger';
import {
  CustomerCancelReason,
  CustomerOrderStatus,
  normalizeOrderNumber,
  OrderLimits,
  Patterns,
  PaymentAttemptStatus,
  PaymentMethod,
  PaymentStatus,
} from '@storeapp/shared';
import { Transform } from 'class-transformer';
import { IsIn, Matches } from 'class-validator';
import { NullableTextField, PkMobileField } from '../../../core/http/fields';
import { CartOptionDto } from '../../cart/dto/cart.dto';
import { StoreImageDto } from '../../storefront/dto/store-image.dto';

export class OrderProductDto {
  @ApiProperty()
  nameEn!: string;

  @ApiProperty()
  nameUr!: string;

  @ApiProperty({ type: [CartOptionDto], description: 'What was chosen, e.g. size and colour' })
  options!: CartOptionDto[];

  @ApiProperty({ type: StoreImageDto, nullable: true })
  image!: StoreImageDto | null;

  @ApiProperty({ type: 'integer', minimum: 1 })
  quantity!: number;
}

export class OrderLineDto extends OrderProductDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Of the product then; it may be gone by now' })
  slug!: string;

  @ApiProperty()
  sku!: string;

  @ApiProperty({ type: 'integer', description: 'Paisa' })
  unitPrice!: number;

  @ApiProperty({ type: 'integer', description: 'Paisa, before the discount' })
  subtotal!: number;

  @ApiProperty({ type: 'integer', description: 'Paisa: its share of the discount' })
  discount!: number;

  @ApiProperty()
  isReturnable!: boolean;
}

export class OrderTimelineEntryDto {
  @ApiProperty({ enum: CustomerOrderStatus, enumName: 'CustomerOrderStatus' })
  status!: CustomerOrderStatus;

  @ApiProperty({ format: 'date-time' })
  at!: string;
}

export class OrderAddressDto {
  @ApiProperty()
  fullName!: string;

  @ApiProperty({ example: '+923001234567' })
  phoneE164!: string;

  @ApiProperty()
  cityEn!: string;

  @ApiProperty()
  cityUr!: string;

  @ApiProperty({ type: String, nullable: true })
  area!: string | null;

  @ApiProperty()
  addressLine1!: string;

  @ApiProperty({ type: String, nullable: true })
  addressLine2!: string | null;

  @ApiProperty({ type: String, nullable: true })
  landmark!: string | null;

  @ApiProperty({ type: String, nullable: true })
  postalCode!: string | null;
}

class OrderHeadDto {
  @ApiProperty({ example: 'ORD-2026-000123' })
  orderNumber!: string;

  @ApiProperty({ enum: CustomerOrderStatus, enumName: 'CustomerOrderStatus' })
  status!: CustomerOrderStatus;

  @ApiProperty({ format: 'date-time' })
  placedAt!: string;

  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' })
  paymentMethod!: PaymentMethod;

  @ApiProperty({ enum: PaymentStatus, enumName: 'PaymentStatus' })
  paymentStatus!: PaymentStatus;

  @ApiProperty({ type: 'integer', description: 'Paisa' })
  total!: number;
}

export class OrderSummaryDto extends OrderHeadDto {
  @ApiProperty({ type: 'integer', description: 'Units' })
  itemCount!: number;

  @ApiProperty({ type: OrderProductDto, description: 'The first line, to recognise the order' })
  firstItem!: OrderProductDto;
}

/** An order, for the customer who placed it. */
export class CustomerOrderDto extends OrderHeadDto {
  @ApiProperty({ type: String, nullable: true, format: 'email' })
  contactEmail!: string | null;

  @ApiProperty({ example: '+923001234567' })
  contactPhoneE164!: string;

  @ApiProperty({ type: OrderAddressDto })
  address!: OrderAddressDto;

  @ApiProperty({ type: String, nullable: true })
  customerNote!: string | null;

  @ApiProperty({ type: [OrderLineDto] })
  lines!: OrderLineDto[];

  @ApiProperty({ type: 'integer', description: 'Paisa' })
  subtotal!: number;

  @ApiProperty({ type: 'integer', description: 'Paisa' })
  discountTotal!: number;

  @ApiProperty({ type: String, nullable: true })
  couponCode!: string | null;

  @ApiProperty({ type: 'integer', description: 'Paisa' })
  shippingFee!: number;

  @ApiProperty({ type: 'integer', description: 'Paisa; 0 when paying online' })
  codFee!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date-time',
    description: 'The order is cancelled when it is not paid by then. Null when it need not be',
  })
  payUntil!: string | null;

  @ApiProperty({
    enum: PaymentAttemptStatus,
    enumName: 'PaymentAttemptStatus',
    nullable: true,
    description: 'PENDING: we do not know yet whether the payment went through',
  })
  lastAttempt!: PaymentAttemptStatus | null;

  @ApiProperty({ description: 'An online payment can be tried (again) now' })
  canPay!: boolean;

  @ApiProperty({ description: 'It can be changed to cash on delivery now' })
  canSwitchToCod!: boolean;

  @ApiProperty({ type: 'integer', description: 'Paisa: the total with cash on delivery' })
  codTotal!: number;

  @ApiProperty()
  canCancel!: boolean;

  @ApiProperty({ type: [OrderTimelineEntryDto], description: 'Oldest first' })
  timeline!: OrderTimelineEntryDto[];

  @ApiProperty({ description: 'Of the public tracking page, `/track/:token`' })
  trackingToken!: string;
}

/** What anybody with the link sees: no prices, and names and numbers are masked. */
export class TrackedOrderDto {
  @ApiProperty({ example: 'ORD-2026-000123' })
  orderNumber!: string;

  @ApiProperty({ enum: CustomerOrderStatus, enumName: 'CustomerOrderStatus' })
  status!: CustomerOrderStatus;

  @ApiProperty({ format: 'date-time' })
  placedAt!: string;

  @ApiProperty({ example: 'A***' })
  name!: string;

  @ApiProperty({ example: '+92300***4567' })
  phone!: string;

  @ApiProperty()
  cityEn!: string;

  @ApiProperty()
  cityUr!: string;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'Paisa to have ready for the courier; null when nothing is due',
  })
  codAmountDue!: number | null;

  @ApiProperty({ type: [OrderProductDto] })
  lines!: OrderProductDto[];

  @ApiProperty({ type: [OrderTimelineEntryDto], description: 'Oldest first' })
  timeline!: OrderTimelineEntryDto[];
}

export class PaymentPageDto {
  @ApiProperty({ description: 'The payment page of the gateway: send the browser there' })
  redirectUrl!: string;
}

export class CancelOrderDto {
  @ApiProperty({ enum: CustomerCancelReason, enumName: 'CustomerCancelReason' })
  @IsIn(Object.values(CustomerCancelReason))
  reason!: CustomerCancelReason;

  @NullableTextField(OrderLimits.NOTE_MAX)
  note: string | null = null;
}

export class TrackLookupDto {
  @ApiProperty({ example: 'ORD-2026-000123' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeOrderNumber(value) : value,
  )
  @Matches(Patterns.ORDER_NUMBER)
  orderNumber!: string;

  @PkMobileField()
  phone!: string;
}

export class TrackingTokenDto {
  @ApiProperty({ description: 'Open `/track/:token`' })
  token!: string;
}
