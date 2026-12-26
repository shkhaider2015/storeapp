/** What a gateway call was for (`payment_transactions.operation`). */
export const PaymentOperation = {
  INITIATE: 'INITIATE',
  VERIFY: 'VERIFY',
  WEBHOOK: 'WEBHOOK',
  REFUND: 'REFUND',
  REFUND_STATUS: 'REFUND_STATUS',
} as const;
export type PaymentOperation = (typeof PaymentOperation)[keyof typeof PaymentOperation];

/** Our own `payments.failure_code` values; any other text comes from the gateway. */
export const PaymentFailure = {
  /** The gateway could not open a payment page. */
  SESSION_FAILED: 'SESSION_FAILED',
  /** Paid, but not the amount or currency of the order. Needs a person. */
  AMOUNT_MISMATCH: 'AMOUNT_MISMATCH',
  /** Paid for an order that is already paid, cancelled or cash on delivery. To be refunded. */
  NEEDS_REFUND: 'NEEDS_REFUND',
} as const;
export type PaymentFailure = (typeof PaymentFailure)[keyof typeof PaymentFailure];

export const PaymentRules = {
  /** The pending-payments job asks the gateway about attempts older than this. */
  VERIFY_AFTER_MINUTES: 10,
  /** Wait between two checks that a customer's page can start. */
  CUSTOMER_VERIFY_SECONDS: 3,
  /** An expired order waits this long for a gateway that does not answer. */
  UNREACHABLE_GRACE_MINUTES: 15,
} as const;
