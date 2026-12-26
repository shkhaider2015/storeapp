import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@storeapp/shared';
import { RequirePermissions } from '../../../core/auth/auth.decorators';
import { VersionDto } from '../../../core/http/fields';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import {
  CreateShippingZoneDto,
  ShippingZoneDto,
  toShippingZoneDto,
  UpdateShippingZoneDto,
} from '../dto/shipping-zone.dto';
import { ShippingZonesService } from '../services/shipping-zones.service';

/** The default fee and threshold are store settings (`/admin/settings/operational`). */
@ApiTags('admin: shipping')
@Controller('admin/shipping/zones')
@RequirePermissions(Permission.SHIPPING_MANAGE)
export class AdminShippingZonesController {
  constructor(private readonly zones: ShippingZonesService) {}

  @Get()
  @ApiOperation({ summary: 'Every shipping zone with its cities' })
  @ApiEnvelopeArrayResponse(ShippingZoneDto)
  @ApiErrorResponses(401, 403)
  async list(): Promise<ShippingZoneDto[]> {
    return (await this.zones.list()).map(toShippingZoneDto);
  }

  @Post()
  @ApiOperation({ summary: 'Create a shipping zone' })
  @ApiEnvelopeResponse(ShippingZoneDto, 201)
  @ApiErrorResponses(400, 401, 403, 409)
  async create(@Body() body: CreateShippingZoneDto): Promise<ShippingZoneDto> {
    return toShippingZoneDto(await this.zones.create(body));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a zone, its fee or its cities' })
  @ApiEnvelopeResponse(ShippingZoneDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateShippingZoneDto,
  ): Promise<ShippingZoneDto> {
    return toShippingZoneDto(await this.zones.update(id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a zone; its cities go back to the default fee' })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() { version }: VersionDto,
  ): Promise<void> {
    await this.zones.remove(id, version);
  }
}
