import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ActorType,
  AdminCancelReason,
  amountToCollect,
  CourierAction,
  CourierCode,
  CouponType,
  Limits,
  Locale,
  LOCALES,
  OrderAdminLimits,
  OrderBalanceAction,
  OrderEditPart,
  OrderNoteKind,
  OrderStatus,
  OrderTimelineKind,
  PaymentAttemptStatus,
  PaymentMethod,
  PaymentStatus,
  refundDue,
  RiskSignal,
} from '@storeapp/shared';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  MayBeOmitted,
  NullableTextField,
  TextField,
  VersionField,
} from '../../../core/http/fields';
import { PageQueryDto } from '../../../core/http/page-query.dto';
import { CartOptionDto } from '../../cart/dto/cart.dto';
import { PhoneRiskProfileDto, toPhoneRiskProfileDto } from '../../cod/dto/phone-risk.dto';
import { StoreImageDto } from '../../storefront/dto/store-image.dto';
import { toStoreImage } from '../../storefront/storefront.mapper';
import { type OrderNote } from '../entities/order-note.entity';
import { type Order } from '../entities/order.entity';
import {
  type AdminOrderDetail,
  type AdminOrderRow,
  type QueueCounts,
  type TimelineEntry,
} from '../services/admin-order-query.service';
import { trackingLink } from '../services/admin-order-actions.service';

const BUSINESS_DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------- requests

/** In a body: searches may hold a phone number, which must stay out of addresses and logs. */
export class AdminOrderSearchDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus, enumName: 'OrderStatus', isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(Object.values(OrderStatus).length)
  @IsIn(Object.values(OrderStatus), { each: true })
  statuses?: OrderStatus[];

  @ApiPropertyOptional({ enum: PaymentStatus, enumName: 'PaymentStatus' })
  @IsOptional()
  @IsIn(Object.values(PaymentStatus))
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional({ enum: PaymentMethod, enumName: 'PaymentMethod' })
  @IsOptional()
  @IsIn(Object.values(PaymentMethod))
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({ format: 'uuid', description: 'Chosen at confirmation' })
  @IsOptional()
  @IsUUID()
  courierId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Delivery city' })
  @IsOptional()
  @IsUUID()
  cityId?: string;

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Placed on or after (Pakistan time)' })
  @IsOptional()
  @Matches(BUSINESS_DAY)
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Placed on or before (Pakistan time)',
  })
  @IsOptional()
  @Matches(BUSINESS_DAY)
  to?: string;

  @ApiPropertyOptional({ description: 'Needs a manual review' })
  @IsOptional()
  @IsBoolean()
  flagged?: boolean;

  @ApiPropertyOptional({
    minLength: OrderAdminLimits.SEARCH_MIN,
    maxLength: Limits.SEARCH_MAX,
    description: 'Order number (or its start), mobile number, name or email',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @MinLength(OrderAdminLimits.SEARCH_MIN)
  @MaxLength(Limits.SEARCH_MAX)
  q?: string;
}

export class ConfirmOrderDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  courierId!: string;

  @NullableTextField(OrderAdminLimits.NOTE_MAX, 'Required when the order needs a review')
  note: string | null = null;

  @VersionField()
  version!: number;
}

export class AdminCancelOrderDto {
  @ApiProperty({ enum: AdminCancelReason, enumName: 'AdminCancelReason' })
  @IsIn(Object.values(AdminCancelReason))
  reasonCode!: AdminCancelReason;

  @NullableTextField(OrderAdminLimits.NOTE_MAX, 'Required with OTHER and with force')
  note: string | null = null;

  @ApiPropertyOptional({
    description: 'Also when the courier refuses to cancel its booking: staff settle that with them',
  })
  @MayBeOmitted()
  @IsBoolean()
  force?: boolean;

  @VersionField()
  version!: number;
}

export class HoldOrderDto {
  @TextField(OrderAdminLimits.NOTE_MAX)
  note!: string;

  @VersionField()
  version!: number;
}

export class ReleaseHoldDto {
  @NullableTextField(OrderAdminLimits.NOTE_MAX)
  note: string | null = null;

  @VersionField()
  version!: number;
}

export class AddOrderNoteDto {
  @ApiProperty({ enum: OrderNoteKind, enumName: 'OrderNoteKind' })
  @IsIn(Object.values(OrderNoteKind))
  kind!: OrderNoteKind;

  @NullableTextField(OrderAdminLimits.NOTE_MAX, 'Required for NOTE')
  body: string | null = null;
}

// ---------------------------------------------------------------- responses

export class OrderCourierDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: CourierCode, enumName: 'CourierCode' })
  code!: CourierCode;

  @ApiProperty()
  name!: string;
}

const toCourier = (order: Order): OrderCourierDto | null =>
  order.selectedCourier
    ? {
        id: order.selectedCourier.id,
        code: order.selectedCourier.code,
        name: order.selectedCourier.name,
      }
    : null;

export class AdminOrderSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'ORD-2026-000123' })
  orderNumber!: string;

  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' })
  status!: OrderStatus;

  @ApiProperty({ enum: PaymentStatus, enumName: 'PaymentStatus' })
  paymentStatus!: PaymentStatus;

  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' })
  paymentMethod!: PaymentMethod;

  @ApiProperty({ type: 'integer', description: 'Paisa' })
  total!: number;

  @ApiProperty()
  contactName!: string;

  @ApiProperty({ example: '+923001234567' })
  contactPhoneE164!: string;

  @ApiProperty()
  cityEn!: string;

  @ApiProperty()
  cityUr!: string;

  @ApiProperty({ type: 'integer', description: 'Units' })
  itemCount!: number;

  @ApiProperty()
  requiresManualReview!: boolean;

  @ApiProperty({ type: 'integer' })
  riskScore!: number;

  @ApiProperty({ type: OrderCourierDto, nullable: true })
  courier!: OrderCourierDto | null;

  @ApiProperty({ format: 'date-time' })
  placedAt!: string;
}

export function toAdminOrderSummaryDto({ order, itemCount }: AdminOrderRow): AdminOrderSummaryDto {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    total: order.total,
    contactName: order.contactName,
    contactPhoneE164: order.contactPhoneE164,
    cityEn: order.shipCityNameEn,
    cityUr: order.shipCityNameUr,
    itemCount,
    requiresManualReview: order.requiresManualReview,
    riskScore: order.riskScore,
    courier: toCourier(order),
    placedAt: order.createdAt.toISOString(),
  };
}

export class QueueCountsDto {
  @ApiProperty({ type: 'integer' }) toConfirm!: number;
  @ApiProperty({ type: 'integer', description: 'Of toConfirm, those that need a review' })
  flagged!: number;
  @ApiProperty({ type: 'integer', description: 'The courier refused or could not be reached' })
  bookingFailed!: number;
  @ApiProperty({ type: 'integer' }) onHold!: number;
  @ApiProperty({ type: 'integer' }) awaitingPayment!: number;
}

export const toQueueCountsDto = (counts: QueueCounts): QueueCountsDto => ({ ...counts });

export class AdminOrderContactDto {
  @ApiProperty() name!: string;
  @ApiProperty() phoneE164!: string;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
}

export class AdminOrderRecipientDto {
  @ApiProperty() fullName!: string;
  @ApiProperty() phoneE164!: string;
}

export class AdminOrderAddressDto {
  @ApiProperty({ format: 'uuid' }) cityId!: string;
  @ApiProperty() cityEn!: string;
  @ApiProperty() cityUr!: string;
  @ApiProperty({ type: String, nullable: true }) area!: string | null;
  @ApiProperty() addressLine1!: string;
  @ApiProperty({ type: String, nullable: true }) addressLine2!: string | null;
  @ApiProperty({ type: String, nullable: true }) landmark!: string | null;
  @ApiProperty({ type: String, nullable: true }) postalCode!: string | null;
}

export class AdminOrderLineDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) variantId!: string;
  @ApiProperty({ format: 'uuid' }) productId!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() nameEn!: string;
  @ApiProperty() nameUr!: string;
  @ApiProperty({ type: [CartOptionDto] }) options!: CartOptionDto[];
  @ApiProperty({ type: StoreImageDto, nullable: true }) image!: StoreImageDto | null;
  @ApiProperty({ type: 'integer' }) unitPrice!: number;
  @ApiProperty({ type: 'integer', nullable: true }) compareAtPrice!: number | null;
  @ApiProperty({ type: 'integer', description: '0: removed by an edit' }) quantity!: number;
  @ApiProperty({ type: 'integer' }) subtotal!: number;
  @ApiProperty({ type: 'integer' }) discount!: number;
  @ApiProperty({ type: 'integer' }) total!: number;
  @ApiProperty() isReturnable!: boolean;
}

export class AdminOrderAmountsDto {
  @ApiProperty({ type: 'integer' }) subtotal!: number;
  @ApiProperty({ type: 'integer' }) discountTotal!: number;
  @ApiProperty({ type: String, nullable: true }) couponCode!: string | null;
  @ApiProperty({ type: 'integer', description: 'Part of discountTotal' }) couponDiscount!: number;
  @ApiProperty({ type: 'integer', description: 'Part of discountTotal' }) manualDiscount!: number;
  @ApiProperty({ type: 'integer' }) shippingFee!: number;
  @ApiProperty({ type: 'integer', nullable: true, description: 'Set by staff' })
  shippingFeeOverride!: number | null;
  @ApiProperty({ type: 'integer' }) codFee!: number;
  @ApiProperty({ type: 'integer' }) taxTotal!: number;
  @ApiProperty({ type: 'integer' }) total!: number;
  @ApiProperty({ type: 'integer' }) paidTotal!: number;
  @ApiProperty({ type: 'integer' }) refundedTotal!: number;
  @ApiProperty({ type: 'integer', description: 'What the courier collects at the door' })
  amountToCollect!: number;
  @ApiProperty({ type: 'integer', description: 'Paid beyond what it costs now' })
  refundDue!: number;
}

export class AdminOrderRiskDto {
  @ApiProperty({ type: 'integer' }) score!: number;
  @ApiProperty({ enum: RiskSignal, enumName: 'RiskSignal', isArray: true })
  signals!: RiskSignal[];
  @ApiProperty() requiresManualReview!: boolean;
  @ApiProperty({ type: PhoneRiskProfileDto, nullable: true, description: 'Of the contact phone' })
  phone!: PhoneRiskProfileDto | null;
}

export class AdminOrderPaymentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: 'integer' }) attemptNo!: number;
  @ApiProperty() provider!: string;
  @ApiProperty({ enum: PaymentAttemptStatus, enumName: 'PaymentAttemptStatus' })
  status!: PaymentAttemptStatus;
  @ApiProperty({ type: 'integer' }) amount!: number;
  @ApiProperty({ type: String, nullable: true }) failureCode!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) completedAt!: string | null;
}

export class OrderNoteDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: OrderNoteKind, enumName: 'OrderNoteKind' }) kind!: OrderNoteKind;
  @ApiProperty({ type: String, nullable: true }) body!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Staff member' }) by!: string | null;
  @ApiProperty({ format: 'date-time' }) at!: string;
}

export function toOrderNoteDto(note: OrderNote): OrderNoteDto {
  return {
    id: note.id,
    kind: note.kind,
    body: note.body,
    by: note.author?.fullName ?? null,
    at: note.createdAt.toISOString(),
  };
}

export class AdminOrderCancellationDto {
  @ApiProperty({ format: 'date-time' }) at!: string;
  @ApiProperty({ enum: ActorType, enumName: 'ActorType', nullable: true })
  byType!: ActorType | null;
  @ApiProperty({ type: String, nullable: true }) reasonCode!: string | null;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
}

export class AdminOrderDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) status!: OrderStatus;
  @ApiProperty({ enum: PaymentStatus, enumName: 'PaymentStatus' }) paymentStatus!: PaymentStatus;
  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' }) paymentMethod!: PaymentMethod;
  @ApiProperty({ enum: LOCALES, description: 'Of the checkout: messages use it' }) locale!: Locale;
  @ApiProperty({ type: 'integer', description: 'Send it back with every change' }) version!: number;
  @ApiProperty({ format: 'date-time' }) placedAt!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) customerId!: string | null;
  @ApiProperty({ type: AdminOrderContactDto }) contact!: AdminOrderContactDto;
  @ApiProperty({ type: AdminOrderRecipientDto }) recipient!: AdminOrderRecipientDto;
  @ApiProperty({ type: AdminOrderAddressDto }) address!: AdminOrderAddressDto;
  @ApiProperty({ type: String, nullable: true }) customerNote!: string | null;
  @ApiProperty({ type: [AdminOrderLineDto], description: 'Removed lines too, with 0' })
  lines!: AdminOrderLineDto[];
  @ApiProperty({ type: AdminOrderAmountsDto }) amounts!: AdminOrderAmountsDto;
  @ApiProperty({ type: AdminOrderRiskDto }) risk!: AdminOrderRiskDto;
  @ApiProperty({ type: OrderCourierDto, nullable: true }) courier!: OrderCourierDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) confirmedAt!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Staff member' })
  confirmedBy!: string | null;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus', nullable: true })
  heldFromStatus!: OrderStatus | null;
  @ApiProperty({ type: AdminOrderCancellationDto, nullable: true })
  cancellation!: AdminOrderCancellationDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reservationExpiresAt!: string | null;
  @ApiProperty({ type: [AdminOrderPaymentDto], description: 'Online attempts, the latest first' })
  payments!: AdminOrderPaymentDto[];
  @ApiProperty({ type: [OrderNoteDto], description: 'The latest first' })
  notes!: OrderNoteDto[];
  @ApiProperty({ description: 'The public tracking page (masked data only)' })
  trackingUrl!: string;
}

export function toAdminOrderDto(detail: AdminOrderDetail, webBaseUrl: string): AdminOrderDto {
  const { order, items, images, discounts, payments, notes, profile } = detail;
  const amountOf = (source: 'COUPON' | 'MANUAL_ADMIN') =>
    discounts.find((discount) => discount.source === source);
  const coupon = amountOf('COUPON');
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    locale: order.locale,
    version: order.version,
    placedAt: order.createdAt.toISOString(),
    customerId: order.customerId,
    contact: {
      name: order.contactName,
      phoneE164: order.contactPhoneE164,
      email: order.contactEmail,
    },
    recipient: { fullName: order.shipFullName, phoneE164: order.shipPhoneE164 },
    address: {
      cityId: order.shipCityId,
      cityEn: order.shipCityNameEn,
      cityUr: order.shipCityNameUr,
      area: order.shipArea,
      addressLine1: order.shipAddressLine1,
      addressLine2: order.shipAddressLine2,
      landmark: order.shipLandmark,
      postalCode: order.shipPostalCode,
    },
    customerNote: order.customerNote,
    lines: items.map((item) => ({
      id: item.id,
      variantId: item.variantId,
      productId: item.productId,
      sku: item.sku,
      slug: item.productSlug,
      nameEn: item.productNameEn,
      nameUr: item.productNameUr,
      options: item.variantOptions,
      image: toStoreImage(item.imageId ? images.get(item.imageId) : null),
      unitPrice: item.unitPrice,
      compareAtPrice: item.compareAtPrice,
      quantity: item.quantity,
      subtotal: item.lineSubtotal,
      discount: item.discountAmount,
      total: item.lineTotal,
      isReturnable: item.isReturnable,
    })),
    amounts: {
      subtotal: order.subtotal,
      discountTotal: order.discountTotal,
      couponCode: order.couponCode,
      // A free-shipping coupon's amount is off the delivery fee, not the items.
      couponDiscount: coupon && coupon.type !== CouponType.FREE_SHIPPING ? coupon.amount : 0,
      manualDiscount: amountOf('MANUAL_ADMIN')?.amount ?? 0,
      shippingFee: order.shippingFee,
      shippingFeeOverride: order.shippingFeeOverride,
      codFee: order.codFee,
      taxTotal: order.taxTotal,
      total: order.total,
      paidTotal: order.paidTotal,
      refundedTotal: order.refundedTotal,
      amountToCollect: amountToCollect(order),
      refundDue: refundDue(order),
    },
    risk: {
      score: order.riskScore,
      signals: order.riskSignals,
      requiresManualReview: order.requiresManualReview,
      phone: profile ? toPhoneRiskProfileDto(profile) : null,
    },
    courier: toCourier(order),
    confirmedAt: order.confirmedAt?.toISOString() ?? null,
    confirmedBy: order.confirmer?.fullName ?? null,
    heldFromStatus: order.heldFromStatus,
    cancellation: order.cancelledAt
      ? {
          at: order.cancelledAt.toISOString(),
          byType: order.cancelledByType as ActorType | null,
          reasonCode: order.cancelReasonCode,
          note: order.cancelNote,
        }
      : null,
    reservationExpiresAt: order.reservationExpiresAt?.toISOString() ?? null,
    payments: payments.map((payment) => ({
      id: payment.id,
      attemptNo: payment.attemptNo,
      provider: payment.provider,
      status: payment.status,
      amount: payment.amount,
      failureCode: payment.failureCode,
      createdAt: payment.createdAt.toISOString(),
      completedAt: payment.completedAt?.toISOString() ?? null,
    })),
    notes: notes.map(toOrderNoteDto),
    trackingUrl: trackingLink(webBaseUrl, order),
  };
}

export class TimelineStatusDto {
  @ApiProperty({ enum: ['status', 'payment_status'] }) field!: string;
  @ApiProperty({ type: String, nullable: true }) from!: string | null;
  @ApiProperty() to!: string;
  @ApiProperty({ example: 'CONFIRM' }) event!: string;
  @ApiProperty({ enum: ActorType, enumName: 'ActorType' }) actorType!: ActorType;
  @ApiProperty({ type: String, nullable: true, description: 'Staff member' })
  actorName!: string | null;
  @ApiProperty({ type: String, nullable: true }) reasonCode!: string | null;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
}

export class TimelineFieldChangeDto {
  @ApiProperty() field!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Personal data is masked' })
  before!: string | number | null;
  @ApiProperty({ type: String, nullable: true }) after!: string | number | null;
}

export class TimelineLineChangeDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) itemId!: string | null;
  @ApiProperty() sku!: string;
  @ApiProperty({ type: 'integer' }) before!: number;
  @ApiProperty({ type: 'integer' }) after!: number;
  @ApiProperty({ type: 'integer' }) unitPrice!: number;
}

export class TimelineEditDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) by!: string | null;
  @ApiProperty() reason!: string;
  @ApiProperty({ enum: OrderEditPart, enumName: 'OrderEditPart', isArray: true })
  parts!: OrderEditPart[];
  @ApiProperty({ type: [TimelineFieldChangeDto] }) fields!: TimelineFieldChangeDto[];
  @ApiProperty({ type: [TimelineLineChangeDto] }) lines!: TimelineLineChangeDto[];
  @ApiProperty({ type: 'integer' }) totalBefore!: number;
  @ApiProperty({ type: 'integer' }) totalAfter!: number;
  @ApiProperty({ enum: OrderBalanceAction, enumName: 'OrderBalanceAction' })
  balanceAction!: OrderBalanceAction;
  @ApiProperty({ type: 'integer' }) balanceAmount!: number;
  @ApiProperty() restarted!: boolean;
  @ApiProperty({ enum: CourierAction, enumName: 'CourierAction' }) courierAction!: CourierAction;
}

export class AdminTimelineEntryDto {
  @ApiProperty({ enum: OrderTimelineKind, enumName: 'OrderTimelineKind' })
  kind!: OrderTimelineKind;
  @ApiProperty({ format: 'date-time' }) at!: string;
  @ApiPropertyOptional({ type: TimelineStatusDto }) status?: TimelineStatusDto;
  @ApiPropertyOptional({ type: TimelineEditDto }) edit?: TimelineEditDto;
  @ApiPropertyOptional({ type: OrderNoteDto }) note?: OrderNoteDto;
}

export function toAdminTimelineEntryDto(entry: TimelineEntry): AdminTimelineEntryDto {
  const at = entry.at.toISOString();
  switch (entry.kind) {
    case OrderTimelineKind.EDIT: {
      const { edit } = entry;
      return {
        kind: entry.kind,
        at,
        edit: {
          id: edit.id,
          by: edit.editor?.fullName ?? null,
          reason: edit.reason,
          parts: edit.parts,
          fields: edit.changes.fields,
          lines: edit.changes.lines.map(({ itemId, sku, before, after, unitPrice }) => ({
            itemId,
            sku,
            before,
            after,
            unitPrice,
          })),
          totalBefore: edit.totalBefore,
          totalAfter: edit.totalAfter,
          balanceAction: edit.balanceAction,
          balanceAmount: edit.balanceAmount,
          restarted: edit.restarted,
          courierAction: edit.courierAction,
        },
      };
    }
    case OrderTimelineKind.NOTE:
      return { kind: entry.kind, at, note: toOrderNoteDto(entry.note) };
    default: {
      const { history } = entry;
      return {
        kind: entry.kind,
        at,
        status: {
          field: history.field,
          from: history.fromStatus,
          to: history.toStatus,
          event: history.event,
          actorType: history.actorType as ActorType,
          actorName: entry.actorName,
          reasonCode: history.reasonCode,
          note: history.note,
        },
      };
    }
  }
}
