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
import { RequirePermissions } from '../../core/auth/auth.decorators';
import { VersionDto } from '../../core/http/fields';
import { Paginated } from '../../core/http/paginated';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../core/swagger/api-responses.decorator';
import { CitiesService } from './cities.service';
import {
  AdminCityDto,
  CityListQueryDto,
  CreateCityDto,
  toAdminCityDto,
  UpdateCityDto,
} from './city.dto';

/** The cities customers can choose, and the shipping zone of each. */
@ApiTags('admin: shipping')
@Controller('admin/cities')
@RequirePermissions(Permission.SHIPPING_MANAGE)
export class AdminCitiesController {
  constructor(private readonly cities: CitiesService) {}

  @Get()
  @ApiOperation({ summary: 'Cities by name' })
  @ApiPaginatedResponse(AdminCityDto)
  @ApiErrorResponses(400, 401, 403)
  async list(@Query() query: CityListQueryDto): Promise<Paginated<AdminCityDto>> {
    const { items, meta } = await this.cities.list(query);
    return new Paginated(items.map(toAdminCityDto), meta);
  }

  @Post()
  @ApiOperation({ summary: 'Add a city' })
  @ApiEnvelopeResponse(AdminCityDto, 201)
  @ApiErrorResponses(400, 401, 403, 409)
  async create(@Body() body: CreateCityDto): Promise<AdminCityDto> {
    return toAdminCityDto(await this.cities.create(body));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a city, its zone, or whether customers can choose it' })
  @ApiEnvelopeResponse(AdminCityDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCityDto,
  ): Promise<AdminCityDto> {
    return toAdminCityDto(await this.cities.update(id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete a city no address uses',
    description: '409 CITY_IN_USE otherwise: deactivate it instead.',
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() { version }: VersionDto,
  ): Promise<void> {
    await this.cities.remove(id, version);
  }
}
