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
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { toAttributeDto, toAttributeValueDto } from '../catalog.mapper';
import {
  AttributeDto,
  AttributeValueDto,
  CreateAttributeDto,
  CreateAttributeValueDto,
  UpdateAttributeDto,
  UpdateAttributeValueDto,
} from '../dto/attribute.dto';
import { OrderedIdsDto, VersionDto } from '../../../core/http/fields';
import { AttributesService } from '../services/attributes.service';

/** Product attributes (Size, Colour, Volume, …) and their values. */
@ApiTags('admin: catalog')
@Controller('admin/attributes')
export class AdminAttributesController {
  constructor(private readonly attributes: AttributesService) {}

  @Get()
  @RequirePermissions(Permission.CATALOG_VIEW)
  @ApiOperation({ summary: 'Every attribute' })
  @ApiEnvelopeArrayResponse(AttributeDto)
  @ApiErrorResponses(401, 403)
  async list(): Promise<AttributeDto[]> {
    return (await this.attributes.list()).map(toAttributeDto);
  }

  @Get(':id')
  @RequirePermissions(Permission.CATALOG_VIEW)
  @ApiOperation({ summary: 'One attribute' })
  @ApiEnvelopeResponse(AttributeDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<AttributeDto> {
    return toAttributeDto(await this.attributes.get(id));
  }

  @Post()
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Create an attribute',
    description: 'The code and type cannot be changed later.',
  })
  @ApiEnvelopeResponse(AttributeDto, 201)
  @ApiErrorResponses(400, 401, 403, 409)
  async create(@Body() body: CreateAttributeDto): Promise<AttributeDto> {
    return toAttributeDto(await this.attributes.create(body));
  }

  @Patch(':id')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Edit an attribute',
    description: '400 URDU_REQUIRED when it is (or becomes) active without its Urdu name.',
  })
  @ApiEnvelopeResponse(AttributeDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateAttributeDto,
  ): Promise<AttributeDto> {
    return toAttributeDto(await this.attributes.update(id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Delete an attribute no category uses' })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Query() query: VersionDto): Promise<void> {
    await this.attributes.remove(id, query.version);
  }

  @Get(':id/values')
  @RequirePermissions(Permission.CATALOG_VIEW)
  @ApiOperation({ summary: 'Values of an attribute, in order' })
  @ApiEnvelopeArrayResponse(AttributeValueDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async listValues(@Param('id', ParseUUIDPipe) id: string): Promise<AttributeValueDto[]> {
    return (await this.attributes.listValues(id)).map(toAttributeValueDto);
  }

  @Post(':id/values')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Add a value',
    description:
      'NUMBER attributes take only `numericValue`; others take `code` and labels, and ' +
      'COLOR_SWATCH also `colorHex`. The code and number cannot be changed later.',
  })
  @ApiEnvelopeResponse(AttributeValueDto, 201)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async createValue(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CreateAttributeValueDto,
  ): Promise<AttributeValueDto> {
    return toAttributeValueDto(await this.attributes.createValue(id, body));
  }

  // Before `:valueId`, which would otherwise match it.
  @Patch(':id/values/reorder')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Order the values; `ids` must list all of them' })
  @ApiEnvelopeArrayResponse(AttributeValueDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async reorderValues(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: OrderedIdsDto,
  ): Promise<AttributeValueDto[]> {
    return (await this.attributes.reorderValues(id, body.ids)).map(toAttributeValueDto);
  }

  @Patch(':id/values/:valueId')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Edit a value' })
  @ApiEnvelopeResponse(AttributeValueDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async updateValue(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('valueId', ParseUUIDPipe) valueId: string,
    @Body() body: UpdateAttributeValueDto,
  ): Promise<AttributeValueDto> {
    return toAttributeValueDto(await this.attributes.updateValue(id, valueId, body));
  }

  @Delete(':id/values/:valueId')
  @HttpCode(204)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Delete a value' })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async removeValue(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('valueId', ParseUUIDPipe) valueId: string,
    @Query() query: VersionDto,
  ): Promise<void> {
    await this.attributes.removeValue(id, valueId, query.version);
  }
}
