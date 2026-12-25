import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiEnvelopeResponse, ApiErrorResponses } from '../../core/swagger/api-responses.decorator';
import { LivenessDto, ReadinessDto } from './health.dto';
import { HealthService } from './health.service';

@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness: the process is up' })
  @ApiEnvelopeResponse(LivenessDto)
  @ApiErrorResponses()
  live(): LivenessDto {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness: database, Redis and storage are reachable' })
  @ApiEnvelopeResponse(ReadinessDto)
  @ApiErrorResponses(503)
  ready(): Promise<ReadinessDto> {
    return this.health.readiness();
  }
}
