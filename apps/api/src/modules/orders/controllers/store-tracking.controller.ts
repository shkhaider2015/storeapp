import { Body, Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { OrderLimits } from '@storeapp/shared';
import { Public } from '../../../core/auth/auth.decorators';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { TrackedOrderDto, TrackingTokenDto, TrackLookupDto } from '../dto/order.dto';
import { toTrackedOrderDto } from '../order.mapper';
import { OrderTrackingService } from '../services/order-tracking.service';

/** Following an order without an account. Personal data is masked (CLAUDE.md rule 16). */
@ApiTags('store: tracking')
@Controller('store/track')
@Public()
export class StoreTrackingController {
  constructor(private readonly tracking: OrderTrackingService) {}

  // Before `:token`, which would match it too if it were a GET.
  @Post('lookup')
  @HttpCode(200)
  @Throttle({ default: { limit: OrderLimits.LOOKUPS_PER_IP_PER_MINUTE, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Find an order by its number and phone',
    description: 'A wrong phone looks like an unknown number: 404.',
  })
  @ApiEnvelopeResponse(TrackingTokenDto)
  @ApiErrorResponses(400, 404, 429)
  async lookup(@Body() { orderNumber, phone }: TrackLookupDto): Promise<TrackingTokenDto> {
    return { token: await this.tracking.lookup(orderNumber, phone) };
  }

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'The masked tracking view' })
  @ApiEnvelopeResponse(TrackedOrderDto)
  @ApiErrorResponses(404, 429)
  async track(@Param('token') token: string): Promise<TrackedOrderDto> {
    return toTrackedOrderDto(await this.tracking.track(token));
  }
}
