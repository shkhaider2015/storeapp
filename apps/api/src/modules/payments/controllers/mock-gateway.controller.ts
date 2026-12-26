import { Controller, Get, Header, Inject, Logger, Param, Query, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../../core/auth/auth.decorators';
import { AppConfig } from '../../../core/config/app-config.service';
import { DomainError } from '../../../core/http/domain-error';
import {
  MOCK_SIGNATURE_HEADER,
  MockPaymentProvider,
} from '../providers/mock/mock-payment.provider';
import {
  type GatewayStatus,
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from '../providers/payment-provider.interface';

const RESULTS: Record<string, GatewayStatus> = {
  pay: 'SUCCEEDED',
  decline: 'FAILED',
  cancel: 'CANCELLED',
};

/**
 * The pretend gateway's payment page, for developers and browser tests: a page of another
 * company, so it is plain English HTML outside our design and translations. Answers only with
 * PAYMENT_PROVIDER=mock, which production refuses.
 */
@ApiExcludeController()
@Controller('mock-gateway/:id')
@Public()
export class MockGatewayController {
  private readonly logger = new Logger(MockGatewayController.name);

  constructor(
    @Inject(PAYMENT_PROVIDER) private readonly configured: PaymentProvider,
    private readonly config: AppConfig,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async page(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const session = await this.provider.session(id);
    if (!session) throw DomainError.notFound('Unknown payment');
    const { amount, currency, orderNumber } = session;
    const link = (result: string, text: string) =>
      `<p><a href="${encodeURIComponent(id)}/finish?result=${result}">${text}</a></p>`;
    res.type('html').send(`<!doctype html><html lang="en"><head><title>Test payment</title>
<meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"></head>
<body><main><h1>Test payment</h1>
<p>No real money moves here. Order ${escapeHtml(orderNumber)}: ${escapeHtml(currency)} ${(amount / 100).toFixed(2)}</p>
${link('pay', 'Pay')}${link('decline', 'Decline the card')}${link('cancel', 'Cancel and go back')}
</main></body></html>`);
  }

  /** A GET, unlike a real gateway's: the page needs no script and no form token. */
  @Get('finish')
  @Header('Cache-Control', 'no-store')
  async finish(
    @Param('id') id: string,
    @Query('result') result: string,
    @Res() res: Response,
  ): Promise<void> {
    const status = Object.hasOwn(RESULTS, result) ? RESULTS[result]! : null;
    const session = status && (await this.provider.finish(id, status));
    if (!session) throw DomainError.notFound('Unknown payment');
    await this.sendWebhook(id, session.status);
    res.redirect(303, session.returnUrl);
  }

  private get provider(): MockPaymentProvider {
    if (this.configured instanceof MockPaymentProvider) return this.configured;
    throw DomainError.notFound('No such page');
  }

  /** Best effort, like the internet: without it the return page and the verify job find out. */
  private async sendWebhook(id: string, status: GatewayStatus): Promise<void> {
    const { body, signature } = this.provider.webhook(id, status);
    try {
      await fetch(`http://127.0.0.1:${this.config.get('API_PORT')}/api/v1/webhooks/payments/mock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [MOCK_SIGNATURE_HEADER]: signature },
        body,
        signal: AbortSignal.timeout(2000),
      });
    } catch (err) {
      this.logger.warn({ err }, 'The mock gateway could not deliver its webhook');
    }
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
