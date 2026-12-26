import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req } from '@nestjs/common';
import { ApiConsumes, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { AuditActorType, ErrorCode, MessageStatus } from '@storeapp/shared';
import type { Request } from 'express';
import { ClsService } from 'nestjs-cls';
import { Public } from '../../../core/auth/auth.decorators';
import { type RequestContextStore } from '../../../core/context/request-context';
import { DomainError } from '../../../core/http/domain-error';
import { ApiErrorResponses } from '../../../core/swagger/api-responses.decorator';
import {
  MESSAGING_PROVIDER,
  type MessagingProvider,
} from '../providers/messaging-provider.interface';
import { MessageLogService } from '../services/message-log.service';
import { MessagingService } from '../services/messaging.service';

const FAILED: readonly MessageStatus[] = [MessageStatus.FAILED, MessageStatus.UNDELIVERED];

/** Delivery reports of SMS and WhatsApp messages. */
@ApiTags('webhooks')
@Controller('webhooks/twilio')
export class TwilioWebhookController {
  constructor(
    @Inject(MESSAGING_PROVIDER) private readonly provider: MessagingProvider,
    private readonly logs: MessageLogService,
    private readonly messaging: MessagingService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {}

  @Post('status')
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Status callback of a Twilio message',
    description:
      'Called by Twilio only: the signature is checked first. Each report is applied once. ' +
      'A failed SMS starts the WhatsApp fallback at once.',
  })
  @ApiConsumes('application/x-www-form-urlencoded')
  @ApiHeader({ name: 'X-Twilio-Signature', required: true })
  @ApiErrorResponses(403)
  async status(@Req() req: Request, @Body() body: Record<string, unknown>): Promise<null> {
    const report = this.provider.parseStatusCallback({
      query: req.originalUrl.split('?')[1] ?? '',
      headers: req.headers,
      body: body ?? {},
    });
    if (!report) {
      throw new DomainError(
        ErrorCode.WEBHOOK_SIGNATURE_INVALID,
        'The signature is not valid',
        HttpStatus.FORBIDDEN,
      );
    }
    this.cls.set('actor', { type: AuditActorType.WEBHOOK });
    const changed = await this.logs.applyReport('TWILIO', report);
    if (changed && FAILED.includes(changed.status)) {
      await this.messaging.checkDeliveryNow(changed.id);
    }
    return null;
  }
}
