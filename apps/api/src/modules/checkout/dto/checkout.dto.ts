import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import {
  AddressLimits,
  CodProblem,
  Limits,
  type Locale,
  LOCALES,
  OrderLimits,
  Patterns,
  PaymentMethod,
} from '@storeapp/shared';
import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  IntField,
  NullableEmailField,
  NullableTextField,
  PkMobileField,
  TextField,
} from '../../../core/http/fields';
import { CodeDto, RequestCodeDto } from '../../auth/dto/customer-auth.dto';
import { CartDto, toCartDto } from '../../cart/dto/cart.dto';
import { CustomerOrderDto } from '../../orders/dto/order.dto';
import { toCustomerOrderDto } from '../../orders/order.mapper';
import {
  type CheckoutQuote,
  type PlacedOrder,
  type PlaceOrderInput,
} from '../services/checkout.service';

const TOKEN_MAX = 100;

function PaymentMethodField(options: { optional?: boolean } = {}) {
  const Property = options.optional ? ApiPropertyOptional : ApiProperty;
  return (target: object, key: string) => {
    Property({ enum: PaymentMethod, enumName: 'PaymentMethod' })(target, key);
    if (options.optional) IsOptional()(target, key);
    IsIn(Object.values(PaymentMethod))(target, key);
  };
}

function PhoneTokenField() {
  return (target: object, key: string) => {
    ApiPropertyOptional({
      type: String,
      nullable: true,
      description: 'From `otp/verify`. Not needed for the signed-in customer\u2019s own number',
    })(target, key);
    IsOptional()(target, key);
    IsString()(target, key);
    MaxLength(TOKEN_MAX)(target, key);
  };
}

export class CheckoutQuoteRequestDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Without it: no delivery fee yet' })
  @IsOptional()
  @IsUUID()
  cityId?: string;

  @PaymentMethodField({ optional: true })
  paymentMethod?: PaymentMethod;

  @PkMobileField({ optional: true })
  phone?: string;

  @PhoneTokenField()
  phoneVerificationToken: string | null = null;
}

export class PaymentMethodOfferDto {
  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' })
  method!: PaymentMethod;

  @ApiProperty()
  available!: boolean;

  @ApiProperty({
    enum: CodProblem,
    enumName: 'CodProblem',
    nullable: true,
    description: 'Why cash on delivery is not available',
  })
  problem!: CodProblem | null;

  @ApiProperty({ type: 'integer', description: 'Paisa, on top of the order' })
  fee!: number;
}

export class CheckoutQuoteDto extends PickType(CartDto, [
  'lines',
  'itemCount',
  'coupon',
  'subtotal',
  'discountTotal',
] as const) {
  @ApiProperty({ type: 'integer', nullable: true, description: 'Paisa; null without a city' })
  shippingFee!: number | null;

  @ApiProperty({ type: 'integer', description: 'Paisa; 0 unless COD is chosen' })
  codFee!: number;

  @ApiProperty({ type: 'integer', description: 'Paisa: send it back as `expectedTotal`' })
  total!: number;

  @ApiProperty({ type: [PaymentMethodOfferDto] })
  paymentMethods!: PaymentMethodOfferDto[];

  @ApiProperty({ description: 'No code is needed for this phone' })
  phoneVerified!: boolean;

  @ApiProperty({ description: 'Everything asked here is in order' })
  canPlaceOrder!: boolean;
}

export function toCheckoutQuoteDto(checkout: CheckoutQuote): CheckoutQuoteDto {
  const { quote, paymentMethods, phoneVerified, canPlaceOrder } = checkout;
  const { lines, itemCount, coupon, subtotal, discountTotal } = toCartDto({
    quote,
    freeShippingThreshold: null,
    merged: [],
    guestCartId: null,
  });
  const { shippingFee, codFee, total } = quote;
  return {
    lines,
    itemCount,
    coupon,
    subtotal,
    discountTotal,
    shippingFee,
    codFee,
    total,
    paymentMethods,
    phoneVerified,
    canPlaceOrder,
  };
}

export class CheckoutCodeRequestDto extends RequestCodeDto {}

export class CheckoutCodeDto extends CodeDto {}

export class PhoneProofDto {
  @ApiProperty({ description: 'Goes with the order, as `phoneVerificationToken`' })
  phoneVerificationToken!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt!: Date;
}

export class CheckoutAddressDto {
  @PkMobileField({ optional: true })
  phone?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  cityId!: string;

  @NullableTextField(AddressLimits.AREA_MAX)
  area: string | null = null;

  @TextField(AddressLimits.LINE_MAX)
  addressLine1!: string;

  @NullableTextField(AddressLimits.LINE_MAX)
  addressLine2: string | null = null;

  @NullableTextField(AddressLimits.LANDMARK_MAX)
  landmark: string | null = null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '54000' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @Matches(Patterns.POSTAL_CODE)
  postalCode: string | null = null;
}

export class PlaceOrderDto {
  @TextField(Limits.PERSON_NAME_MAX)
  fullName!: string;

  @PkMobileField()
  phone!: string;

  @NullableEmailField('For a confirmation by email too')
  email: string | null = null;

  @ApiProperty({
    type: CheckoutAddressDto,
    description: '`phone`: of whoever is at the door, when it is another one',
  })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => CheckoutAddressDto)
  address!: CheckoutAddressDto;

  @NullableTextField(OrderLimits.NOTE_MAX)
  customerNote: string | null = null;

  @PaymentMethodField()
  paymentMethod!: PaymentMethod;

  @ApiProperty({ enum: LOCALES, description: 'Language of our messages about the order' })
  @IsIn(LOCALES)
  locale!: Locale;

  @IntField({
    min: 0,
    max: Number.MAX_SAFE_INTEGER,
    description: 'Paisa: the total the customer saw. Only compared, never used',
  })
  expectedTotal!: number;

  @PhoneTokenField()
  phoneVerificationToken: string | null = null;
}

export function toPlaceOrderInput(dto: PlaceOrderDto): PlaceOrderInput {
  const { phone, address, ...rest } = dto;
  const { phone: otherPhone, ...place } = address;
  return { ...rest, phoneE164: phone, address: { ...place, phoneE164: otherPhone ?? null } };
}

export class CheckoutPaymentDto {
  @ApiProperty({ description: 'Send the browser there' })
  redirectUrl!: string;
}

export class PlacedOrderDto {
  @ApiProperty({ type: CustomerOrderDto })
  order!: CustomerOrderDto;

  @ApiProperty({
    type: CheckoutPaymentDto,
    nullable: true,
    description:
      'Null for cash on delivery. Null for ONLINE too when the gateway did not open a page: ' +
      'the order page offers another try',
  })
  payment!: CheckoutPaymentDto | null;
}

export function toPlacedOrderDto({ view, redirectUrl }: PlacedOrder): PlacedOrderDto {
  return { order: toCustomerOrderDto(view), payment: redirectUrl ? { redirectUrl } : null };
}
