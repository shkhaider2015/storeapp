import { Controller, HttpCode, Param, Post, type RawBodyRequest, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { AuditActorType } from '@storeapp/shared';
import type { Request } from 'express';
import { ClsService } from 'nestjs-cls';
import { Public } from '../../../core/auth/auth.decorators';
import { type RequestContextStore } from '../../../core/context/request-context';
import { ApiErrorResponses } from '../../../core/swagger/api-responses.decorator';
import { PaymentWebhooksService } from '../services/payment-webhooks.service';

/** Called by the payment gateway only. */
@ApiTags('webhooks')
@Controller('webhooks/payments')
export class PaymentWebhookController {
  constructor(
    private readonly webhooks: PaymentWebhooksService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {}

  @Post(':provider')
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Event of the payment gateway',
    description:
      'The signature over the raw body is checked first. Each event is handled once, in the ' +
      'background, and only after asking the gateway itself.',
  })
  @ApiErrorResponses(403, 404)
  async receive(
    @Param('provider') provider: string,
    @Req() req: RawBodyRequest<Request>,
  ): Promise<null> {
    this.cls.set('actor', { type: AuditActorType.WEBHOOK });
    await this.webhooks.receive(provider, req.headers, req.rawBody ?? Buffer.alloc(0));
    return null;
  }
}
