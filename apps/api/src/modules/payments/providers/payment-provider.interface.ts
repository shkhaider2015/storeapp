import { type Locale } from '@storeapp/shared';
import type { IncomingHttpHeaders } from 'node:http';

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export type GatewayStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'EXPIRED';

export interface CreatePaymentRequest {
  /** Our payment id: the gateway gets it as its reference. */
  reference: string;
  orderNumber: string;
  /** Paisa. */
  amount: number;
  currency: string;
  locale: Locale;
  /** Where the gateway sends the browser afterwards, whatever happened. */
  returnUrl: string;
}

export interface CreatedPayment {
  providerPaymentId: string;
  /** The gateway's own page. Card data is entered there and nowhere else. */
  redirectUrl: string;
}

export interface GatewayResult {
  status: GatewayStatus;
  /** Paisa actually paid (or asked for, while it is not paid). */
  amount: number;
  currency: string;
  failureCode?: string;
  failureMessage?: string;
}

export interface GatewayEvent {
  /** Unique per event: a repeated one is ignored. */
  eventId: string;
  providerPaymentId: string;
  status: GatewayStatus;
}

export interface RefundRequest {
  providerPaymentId: string;
  amount: number;
  currency: string;
  /** The same key never refunds twice. */
  idempotencyKey: string;
}

export interface GatewayRefund {
  refundId: string;
  status: 'PENDING' | 'COMPLETED' | 'FAILED';
}

export interface PaymentCapabilities {
  hostedPage: boolean;
  embeddedFields: boolean;
  webhooks: boolean;
  partialRefunds: boolean;
  paymentLinks: boolean;
}

/**
 * An online payment gateway (docs/07-integrations.md §1). Implementations translate; what a
 * payment means for the order is decided in the `orders` module. They throw when the gateway
 * cannot be reached or refuses the call.
 */
export interface PaymentProvider {
  /** `payments.provider`, and the last part of the webhook address in lower case. */
  readonly name: string;
  /** False: credentials are missing, so paying online is not offered. */
  readonly configured: boolean;
  readonly capabilities: PaymentCapabilities;
  createPayment(request: CreatePaymentRequest): Promise<CreatedPayment>;
  /** Asks the gateway, server to server. The only thing that makes a payment count. */
  verifyPayment(providerPaymentId: string): Promise<GatewayResult>;
  /** Null when the signature is missing or wrong. */
  parseWebhook(headers: IncomingHttpHeaders, rawBody: Buffer): GatewayEvent | null;
  refund(request: RefundRequest): Promise<GatewayRefund>;
  getRefundStatus(refundId: string): Promise<GatewayRefund>;
}
