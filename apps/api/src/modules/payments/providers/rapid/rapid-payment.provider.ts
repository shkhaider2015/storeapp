import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import { DomainError } from '../../../../core/http/domain-error';
import { type PaymentProvider } from '../payment-provider.interface';

/**
 * Placeholder for Rapid Gateway: its documentation is not available yet, so nothing about its
 * API is assumed here (docs/07-integrations.md §1 lists the open questions).
 */
export class RapidPaymentProvider implements PaymentProvider {
  readonly name = 'RAPID';
  readonly configured = false;
  readonly capabilities = {
    hostedPage: false,
    embeddedFields: false,
    webhooks: false,
    partialRefunds: false,
    paymentLinks: false,
  };

  createPayment = notConfigured;
  verifyPayment = notConfigured;
  refund = notConfigured;
  getRefundStatus = notConfigured;

  parseWebhook(): null {
    return null;
  }
}

function notConfigured(): Promise<never> {
  return Promise.reject(
    new DomainError(
      ErrorCode.NOT_CONFIGURED,
      'Online payment is not configured',
      HttpStatus.SERVICE_UNAVAILABLE,
    ),
  );
}
