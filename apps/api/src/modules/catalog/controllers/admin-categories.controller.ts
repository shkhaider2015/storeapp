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
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@storeapp/shared';
import { CurrentStaff, RequirePermissions } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { toCategoryAttributesDto } from '../catalog.mapper';
import {
  CategoryAttributesDto,
  CategoryDto,
  CreateCategoryDto,
  MoveCategoryDto,
  ReorderCategoriesDto,
  ReplaceCategoryAttributesDto,
  UpdateCategoryDto,
} from '../dto/category.dto';
import { VersionDto } from '../../../core/http/fields';
import { CategoriesService } from '../services/categories.service';
import { CategoryAttributesService } from '../services/category-attributes.service';

/** The category tree and the attributes each category's products have. */
@ApiTags('admin: catalog')
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(
    private readonly categories: CategoriesService,
    private readonly categoryAttributes: CategoryAttributesService,
  ) {}

  @Get()
  @RequirePermissions(Permission.CATALOG_VIEW)
  @ApiOperation({
    summary: 'The whole category tree',
    description: 'A flat list in display order: each category comes right before its children.',
  })
  @ApiEnvelopeArrayResponse(CategoryDto)
  @ApiErrorResponses(401, 403)
  list(): Promise<CategoryDto[]> {
    return this.categories.list();
  }

  @Get(':id')
  @RequirePermissions(Permission.CATALOG_VIEW)
  @ApiOperation({ summary: 'One category' })
  @ApiEnvelopeResponse(CategoryDto)
  @ApiErrorResponses(400, 401, 403, 404)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<CategoryDto> {
    return this.categories.get(id);
  }

  @Post()
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Create a category',
    description: 'Starts as DRAFT, last among its siblings.',
  })
  @ApiEnvelopeResponse(CategoryDto, 201)
  @ApiErrorResponses(400, 401, 403, 409)
  create(@Body() body: CreateCategoryDto): Promise<CategoryDto> {
    return this.categories.create(body);
  }

  // Before `:id`, which would otherwise match it.
  @Patch('reorder')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Order the children of one category (or the top level)',
    description: '409 VERSION_CONFLICT when `ids` is not exactly the current children.',
  })
  @ApiEnvelopeArrayResponse(CategoryDto)
  @ApiErrorResponses(400, 401, 403, 409)
  reorder(@Body() body: ReorderCategoriesDto): Promise<CategoryDto[]> {
    return this.categories.reorder(body.parentId, body.ids);
  }

  @Patch(':id')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Edit a category',
    description: 'A published category must keep its Urdu fields (400 URDU_REQUIRED).',
  })
  @ApiEnvelopeResponse(CategoryDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCategoryDto,
  ): Promise<CategoryDto> {
    return this.categories.update(id, body);
  }

  @Patch(':id/move')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Move a category and everything below it to another parent',
    description:
      '409 CATEGORY_MOVE_INVALID into itself or too deep; 409 ATTRIBUTE_ROLE_CONFLICT when an ' +
      'attribute has another role above the new place.',
  })
  @ApiEnvelopeResponse(CategoryDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MoveCategoryDto,
  ): Promise<CategoryDto> {
    return this.categories.move(id, body.parentId, body.version);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Publish a category',
    description: '400 URDU_REQUIRED lists the Urdu fields still missing in `details`.',
  })
  @ApiEnvelopeResponse(CategoryDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VersionDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<CategoryDto> {
    return this.categories.publish(id, body.version, actor.id);
  }

  @Post(':id/unpublish')
  @HttpCode(200)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Take a category back to draft (hides everything below it too)' })
  @ApiEnvelopeResponse(CategoryDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  unpublish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VersionDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<CategoryDto> {
    return this.categories.unpublish(id, body.version, actor.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Delete a category without subcategories' })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Query() query: VersionDto): Promise<void> {
    await this.categories.remove(id, query.version);
  }

  @Get(':id/attributes')
  @RequirePermissions(Permission.CATALOG_VIEW)
  @ApiOperation({ summary: 'Attributes of a category: its own and the inherited ones' })
  @ApiEnvelopeResponse(CategoryAttributesDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async getAttributes(@Param('id', ParseUUIDPipe) id: string): Promise<CategoryAttributesDto> {
    return toCategoryAttributesDto(await this.categoryAttributes.get(id));
  }

  @Put(':id/attributes')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Replace the attributes assigned to a category',
    description:
      'Subcategories inherit them. An inherited attribute may be listed to change required or ' +
      'filterable, but not its role (409 ATTRIBUTE_ROLE_CONFLICT).',
  })
  @ApiEnvelopeResponse(CategoryAttributesDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async replaceAttributes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReplaceCategoryAttributesDto,
  ): Promise<CategoryAttributesDto> {
    return toCategoryAttributesDto(
      await this.categoryAttributes.replace(id, body.version, body.attributes),
    );
  }
}
