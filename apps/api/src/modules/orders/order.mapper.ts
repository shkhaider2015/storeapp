import {
  amountToCollect,
  customerOrderStatus,
  maskPhone,
  maskText,
  PaymentMethod,
  PaymentStatus,
} from '@storeapp/shared';
import { type ImageDto } from '../media/dto/image.dto';
import { toStoreImage } from '../storefront/storefront.mapper';
import {
  type CustomerOrderDto,
  type OrderProductDto,
  type OrderSummaryDto,
  type OrderTimelineEntryDto,
  type TrackedOrderDto,
} from './dto/order.dto';
import { type OrderItem } from './entities/order-item.entity';
import { type Order } from './entities/order.entity';
import {
  type OrderContent,
  type OrderView,
  type TimelineEntry,
  type TrackedOrder,
} from './services/order-query.service';

function toOrderProduct(item: OrderItem, images: Map<string, ImageDto>): OrderProductDto {
  return {
    nameEn: item.productNameEn,
    nameUr: item.productNameUr,
    options: item.variantOptions,
    image: toStoreImage(item.imageId ? images.get(item.imageId) : null),
    quantity: item.quantity,
  };
}

function toHead(order: Order) {
  return {
    orderNumber: order.orderNumber,
    status: customerOrderStatus(order.status),
    placedAt: order.createdAt.toISOString(),
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    total: order.total,
  };
}

const toTimelineDto = (timeline: TimelineEntry[]): OrderTimelineEntryDto[] =>
  timeline.map(({ status, at }) => ({ status, at: at.toISOString() }));

export function toOrderSummaryDto({ order, items, images }: OrderContent): OrderSummaryDto {
  return {
    ...toHead(order),
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    firstItem: toOrderProduct(items[0]!, images),
  };
}

export function toCustomerOrderDto(view: OrderView): CustomerOrderDto {
  const { order, items, images, timeline } = view;
  const { lastAttempt, canPay, canSwitchToCod, codTotal, canCancel } = view;
  return {
    ...toHead(order),
    contactEmail: order.contactEmail,
    contactPhoneE164: order.contactPhoneE164,
    address: {
      fullName: order.shipFullName,
      phoneE164: order.shipPhoneE164,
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
      ...toOrderProduct(item, images),
      id: item.id,
      slug: item.productSlug,
      sku: item.sku,
      unitPrice: item.unitPrice,
      subtotal: item.lineSubtotal,
      discount: item.discountAmount,
      isReturnable: item.isReturnable,
    })),
    subtotal: order.subtotal,
    discountTotal: order.discountTotal,
    couponCode: order.couponCode,
    shippingFee: order.shippingFee,
    codFee: order.codFee,
    payUntil: canPay || canSwitchToCod ? order.reservationExpiresAt!.toISOString() : null,
    lastAttempt,
    canPay,
    canSwitchToCod,
    codTotal,
    canCancel,
    timeline: toTimelineDto(timeline),
    trackingToken: order.trackingToken,
  };
}

/** The link travels by SMS and may be forwarded: nothing here identifies anybody. */
export function toTrackedOrderDto({
  order,
  items,
  images,
  timeline,
}: TrackedOrder): TrackedOrderDto {
  // Cash on delivery, or the rest of a paid order that staff made dearer.
  const due =
    order.paymentStatus === PaymentStatus.COD_PENDING ||
    (order.paymentMethod === PaymentMethod.ONLINE &&
      order.paymentStatus === PaymentStatus.PAID &&
      amountToCollect(order) > 0);
  return {
    orderNumber: order.orderNumber,
    status: customerOrderStatus(order.status),
    placedAt: order.createdAt.toISOString(),
    name: maskText(order.shipFullName),
    phone: maskPhone(order.contactPhoneE164),
    cityEn: order.shipCityNameEn,
    cityUr: order.shipCityNameUr,
    codAmountDue: due ? amountToCollect(order) : null,
    lines: items.map((item) => toOrderProduct(item, images)),
    timeline: toTimelineDto(timeline),
  };
}
