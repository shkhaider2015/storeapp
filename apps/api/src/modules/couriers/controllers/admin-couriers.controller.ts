import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ErrorCode, Permission } from '@storeapp/shared';
import {
  CurrentStaff,
  RequireAnyPermission,
  RequirePermissions,
} from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import { Paginated } from '../../../core/http/paginated';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../core/swagger/api-responses.decorator';
import {
  CourierDto,
  CoverageQueryDto,
  CoverageRowDto,
  SetCoverageOverrideDto,
  toCourierDto,
  toCoverageRowDto,
} from '../dto/courier.dto';
import { CourierCitySync } from '../services/courier-city-sync.service';
import { CourierCoverageService } from '../services/courier-coverage.service';
import { CouriersService } from '../services/couriers.service';

/** Couriers and the cities they serve (docs/05-api.md "Shipments and couriers"). */
@ApiTags('admin: couriers')
@Controller('admin/couriers')
export class AdminCouriersController {
  constructor(
    private readonly couriers: CouriersService,
    private readonly coverage: CourierCoverageService,
    private readonly sync: CourierCitySync,
  ) {}

  @Get()
  @RequireAnyPermission(
    Permission.SHIPMENTS_VIEW,
    Permission.COURIERS_COVERAGE,
    Permission.ORDERS_CONFIRM,
  )
  @ApiOperation({ summary: 'Every courier, with whether it can be used now' })
  @ApiEnvelopeArrayResponse(CourierDto)
  @ApiErrorResponses(401, 403)
  async list(): Promise<CourierDto[]> {
    return (await this.couriers.list()).map(toCourierDto);
  }

  @Get(':id/coverage')
  @RequirePermissions(Permission.COURIERS_COVERAGE)
  @ApiOperation({
    summary: 'Cities and whether the courier serves them',
    description: 'Active cities, and inactive ones with an override, by province and name.',
  })
  @ApiPaginatedResponse(CoverageRowDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async coverageOf(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CoverageQueryDto,
  ): Promise<Paginated<CoverageRowDto>> {
    const { items, meta } = await this.coverage.list(id, query);
    return new Paginated(items.map(toCoverageRowDto), meta);
  }

  @Put(':id/coverage/:cityId')
  @RequirePermissions(Permission.COURIERS_COVERAGE)
  @ApiOperation({
    summary: 'Allow or block the courier for a city, or clear that',
    description:
      'ALLOW: staff know the courier delivers there, cash on delivery included. BLOCK: never ' +
      'offered for the city, whatever its list says.',
  })
  @ApiEnvelopeResponse(CoverageRowDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async setOverride(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('cityId', ParseUUIDPipe) cityId: string,
    @Body() { override, reason }: SetCoverageOverrideDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<CoverageRowDto> {
    if (override !== null && !reason) {
      throw DomainError.invalidField('reason', 'isNotEmpty', 'Say why');
    }
    return toCoverageRowDto(
      await this.coverage.setOverride(id, cityId, override, reason, staff.id),
    );
  }

  @Post(':id/coverage/sync')
  @RequirePermissions(Permission.COURIERS_COVERAGE)
  @HttpCode(202)
  @ApiOperation({
    summary: "Fetch the courier's city list now",
    description: 'Runs in the background; it also runs every night at 03:00 Pakistan time.',
  })
  @ApiResponse({ status: 202, description: 'Queued' })
  @ApiErrorResponses(401, 403, 404, 409)
  async requestSync(@Param('id', ParseUUIDPipe) id: string): Promise<null> {
    const { configured } = await this.couriers.get(id);
    if (!configured) {
      throw DomainError.conflict(ErrorCode.COURIER_UNAVAILABLE, 'This courier is not configured');
    }
    await this.sync.request(id);
    return null;
  }
}
