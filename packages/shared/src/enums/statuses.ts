// Status values for every state machine (docs/03-state-machines.md).
// Columns store these as text with a CHECK constraint built from these lists.

export const OrderStatus = {
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  PENDING_CONFIRMATION: 'PENDING_CONFIRMATION',
  CONFIRMED: 'CONFIRMED',
  PICKING: 'PICKING',
  PICKED: 'PICKED',
  VERIFYING: 'VERIFYING',
  VERIFIED: 'VERIFIED',
  PACKING: 'PACKING',
  READY_FOR_COURIER: 'READY_FOR_COURIER',
  HANDED_TO_COURIER: 'HANDED_TO_COURIER',
  IN_TRANSIT: 'IN_TRANSIT',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  DELIVERY_FAILED: 'DELIVERY_FAILED',
  RETURNING: 'RETURNING',
  RETURNED: 'RETURNED',
  ON_HOLD: 'ON_HOLD',
  CANCELLED: 'CANCELLED',
  LOST: 'LOST',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

/** Order-level payment status (`orders.payment_status`), ONLINE and COD. */
export const PaymentStatus = {
  UNPAID: 'UNPAID',
  FAILED: 'FAILED',
  EXPIRED: 'EXPIRED',
  PAID: 'PAID',
  COD_PENDING: 'COD_PENDING',
  COLLECTED_BY_COURIER: 'COLLECTED_BY_COURIER',
  SETTLED: 'SETTLED',
  VOIDED: 'VOIDED',
  PARTIALLY_REFUNDED: 'PARTIALLY_REFUNDED',
  REFUNDED: 'REFUNDED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

/** One online payment attempt (`payments.status`). */
export const PaymentAttemptStatus = {
  CREATED: 'CREATED',
  PENDING: 'PENDING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
} as const;
export type PaymentAttemptStatus = (typeof PaymentAttemptStatus)[keyof typeof PaymentAttemptStatus];

export const FulfillmentTaskStatus = {
  WAITING: 'WAITING',
  CLAIMED: 'CLAIMED',
  DONE: 'DONE',
  REJECTED: 'REJECTED',
  BLOCKED: 'BLOCKED',
  CANCELLED: 'CANCELLED',
} as const;
export type FulfillmentTaskStatus =
  (typeof FulfillmentTaskStatus)[keyof typeof FulfillmentTaskStatus];

/** Shipment status for forward deliveries and reverse (return) pickups. */
export const ShipmentStatus = {
  PENDING_BOOKING: 'PENDING_BOOKING',
  BOOKED: 'BOOKED',
  BOOKING_FAILED: 'BOOKING_FAILED',
  HANDED_OVER: 'HANDED_OVER',
  PICKED_UP: 'PICKED_UP',
  PICKUP_FAILED: 'PICKUP_FAILED',
  IN_TRANSIT: 'IN_TRANSIT',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  DELIVERY_FAILED: 'DELIVERY_FAILED',
  REATTEMPT_REQUESTED: 'REATTEMPT_REQUESTED',
  RTO_IN_TRANSIT: 'RTO_IN_TRANSIT',
  RETURNED_TO_ORIGIN: 'RETURNED_TO_ORIGIN',
  LOST: 'LOST',
  CANCELLED: 'CANCELLED',
} as const;
export type ShipmentStatus = (typeof ShipmentStatus)[keyof typeof ShipmentStatus];

export const ReturnStatus = {
  REQUESTED: 'REQUESTED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  PICKUP_SCHEDULED: 'PICKUP_SCHEDULED',
  AWAITING_DROP_OFF: 'AWAITING_DROP_OFF',
  IN_TRANSIT: 'IN_TRANSIT',
  RECEIVED: 'RECEIVED',
  INSPECTED: 'INSPECTED',
  RESOLUTION_PENDING: 'RESOLUTION_PENDING',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type ReturnStatus = (typeof ReturnStatus)[keyof typeof ReturnStatus];

/** Staff account status (`staff_users.status`). */
export const StaffUserStatus = {
  /** Invited; no password yet, cannot sign in. */
  INVITED: 'INVITED',
  ACTIVE: 'ACTIVE',
  DEACTIVATED: 'DEACTIVATED',
} as const;
export type StaffUserStatus = (typeof StaffUserStatus)[keyof typeof StaffUserStatus];

/** Category publishing status (`categories.status`). */
export const CategoryStatus = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
} as const;
export type CategoryStatus = (typeof CategoryStatus)[keyof typeof CategoryStatus];

/** Product publishing status (`products.status`). */
export const ProductStatus = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  /** Kept for old orders and reports; not for sale. */
  ARCHIVED: 'ARCHIVED',
} as const;
export type ProductStatus = (typeof ProductStatus)[keyof typeof ProductStatus];

/** Whether a variant is for sale (`product_variants.status`). */
export const VariantStatus = {
  ACTIVE: 'ACTIVE',
  DISABLED: 'DISABLED',
} as const;
export type VariantStatus = (typeof VariantStatus)[keyof typeof VariantStatus];

/** Image processing status (`images.status`). */
export const ImageStatus = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  READY: 'READY',
  FAILED: 'FAILED',
} as const;
export type ImageStatus = (typeof ImageStatus)[keyof typeof ImageStatus];

/** `customers.status`. SUSPENDED by staff; DELETED once the personal data is erased. */
export const CustomerStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  DELETED: 'DELETED',
} as const;
export type CustomerStatus = (typeof CustomerStatus)[keyof typeof CustomerStatus];

/** One SMS, WhatsApp message or email (`message_logs.status`). */
export const MessageStatus = {
  QUEUED: 'QUEUED',
  /** Accepted by the provider. */
  SENT: 'SENT',
  DELIVERED: 'DELIVERED',
  FAILED: 'FAILED',
  UNDELIVERED: 'UNDELIVERED',
} as const;
export type MessageStatus = (typeof MessageStatus)[keyof typeof MessageStatus];

/** Entities whose status changes are recorded in `status_history`. */
export const StatusEntityType = {
  ORDER: 'ORDER',
  PAYMENT: 'PAYMENT',
  SHIPMENT: 'SHIPMENT',
  RETURN: 'RETURN',
  FULFILLMENT_TASK: 'FULFILLMENT_TASK',
  REFUND: 'REFUND',
  STAFF_USER: 'STAFF_USER',
  CATEGORY: 'CATEGORY',
  IMAGE: 'IMAGE',
  PRODUCT: 'PRODUCT',
  PRODUCT_VARIANT: 'PRODUCT_VARIANT',
  MESSAGE: 'MESSAGE',
} as const;
export type StatusEntityType = (typeof StatusEntityType)[keyof typeof StatusEntityType];
