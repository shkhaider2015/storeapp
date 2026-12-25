import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelopeResponse, ApiErrorResponses } from '../../core/swagger/api-responses.decorator';
import { PublicSettingsDto } from './settings.dto';
import { toPublicSettings } from './settings.mapper';
import { SettingsService } from './settings.service';

/** Public store configuration. Admin updates (PATCH /admin/settings/*) arrive with staff auth in Phase 3. */
@ApiTags('store')
@Controller('store')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('settings')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ summary: 'Brand, theme, contact and checkout rules for the storefront' })
  @ApiEnvelopeResponse(PublicSettingsDto)
  @ApiErrorResponses(429, 503)
  async getPublic(): Promise<PublicSettingsDto> {
    return toPublicSettings(await this.settings.get());
  }
}
