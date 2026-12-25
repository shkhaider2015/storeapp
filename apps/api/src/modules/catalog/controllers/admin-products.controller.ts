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
import { VersionDto } from '../../../core/http/fields';
import { Paginated } from '../../../core/http/paginated';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../core/swagger/api-responses.decorator';
import { toProductDto } from '../catalog.mapper';
import {
  BulkUpdateVariantsDto,
  CombinationPreviewDto,
  CreateProductDto,
  GenerateVariantsDto,
  PreviewVariantsDto,
  ProductDto,
  ProductListQueryDto,
  ProductSummaryDto,
  ReplaceAxesDto,
  ReplaceProductImagesDto,
  ReplaceSpecificationsDto,
  ReplaceVariantImagesDto,
  UpdateProductDto,
  UpdateVariantDto,
} from '../dto/product.dto';
import { ProductAttributesService } from '../services/product-attributes.service';
import { ProductVariantsService } from '../services/product-variants.service';
import { ProductsService } from '../services/products.service';

const Id = () => Param('id', ParseUUIDPipe);
const VariantId = () => Param('variantId', ParseUUIDPipe);

/** Products and their variants. Every change answers with the whole product. */
@ApiTags('admin: catalog')
@Controller('admin/products')
export class AdminProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly attributes: ProductAttributesService,
    private readonly variants: ProductVariantsService,
  ) {}

  @Get()
  @RequirePermissions(Permission.CATALOG_VIEW)
  @ApiOperation({ summary: 'Products, last edited first' })
  @ApiPaginatedResponse(ProductSummaryDto)
  @ApiErrorResponses(400, 401, 403)
  list(@Query() query: ProductListQueryDto): Promise<Paginated<ProductSummaryDto>> {
    return this.products.list(query);
  }

  @Get(':id')
  @RequirePermissions(Permission.CATALOG_VIEW)
  @ApiOperation({ summary: 'One product with its specifications, images and variants' })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async get(@Id() id: string): Promise<ProductDto> {
    return toProductDto(await this.products.get(id));
  }

  @Post()
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Create a draft product' })
  @ApiEnvelopeResponse(ProductDto, 201)
  @ApiErrorResponses(400, 401, 403, 409)
  async create(
    @Body() body: CreateProductDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.products.create(body, actor.id));
  }

  @Patch(':id')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Edit a product',
    description:
      '400 PRODUCT_NOT_READY when a published product would become incomplete. ' +
      '409 PRODUCT_HAS_VARIANTS when the new category lacks attributes the variants use.',
  })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async update(
    @Id() id: string,
    @Body() body: UpdateProductDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.products.update(id, body, actor.id));
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Delete a product that is not published and has no stock',
    description: '409 PRODUCT_PUBLISHED or VARIANT_HAS_STOCK.',
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async remove(@Id() id: string, @Query() query: VersionDto): Promise<void> {
    await this.products.remove(id, query.version);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Publish a draft',
    description: '400 PRODUCT_NOT_READY; `details` lists what is missing, like `issues` does.',
  })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async publish(
    @Id() id: string,
    @Body() body: VersionDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.products.publish(id, body.version, actor.id));
  }

  @Post(':id/unpublish')
  @HttpCode(200)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Take a product back to draft' })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async unpublish(
    @Id() id: string,
    @Body() body: VersionDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.products.unpublish(id, body.version, actor.id));
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Archive a product that is no longer sold' })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async archive(
    @Id() id: string,
    @Body() body: VersionDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.products.archive(id, body.version, actor.id));
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Bring an archived product back as a draft' })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async restore(
    @Id() id: string,
    @Body() body: VersionDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.products.restore(id, body.version, actor.id));
  }

  @Put(':id/specifications')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Replace the specifications' })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async setSpecifications(
    @Id() id: string,
    @Body() body: ReplaceSpecificationsDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(
      await this.attributes.setSpecifications(id, body.version, body.specifications, actor.id),
    );
  }

  @Put(':id/axes')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Choose what the variants differ in',
    description: 'With variants only the order can change, else 409 PRODUCT_HAS_VARIANTS.',
  })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async setAxes(
    @Id() id: string,
    @Body() body: ReplaceAxesDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(
      await this.attributes.setAxes(id, body.version, body.attributeIds, actor.id),
    );
  }

  @Put(':id/images')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Replace the gallery',
    description: 'An image taken out is also taken off the variants, and deleted if unused.',
  })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async setImages(
    @Id() id: string,
    @Body() body: ReplaceProductImagesDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.products.setImages(id, body.version, body.imageIds, actor.id));
  }

  @Post(':id/variants/preview')
  @HttpCode(200)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'List every combination of the chosen values',
    description: 'Saves nothing. Send the ones to create to `variants/generate`.',
  })
  @ApiEnvelopeArrayResponse(CombinationPreviewDto)
  @ApiErrorResponses(400, 401, 403, 404)
  previewVariants(
    @Id() id: string,
    @Body() body: PreviewVariantsDto,
  ): Promise<CombinationPreviewDto[]> {
    return this.variants.preview(id, body.selections);
  }

  @Post(':id/variants/generate')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Create variants, all or none',
    description: '409 CONFLICT for a combination, SKU or barcode that is already in use.',
  })
  @ApiEnvelopeResponse(ProductDto, 201)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async generateVariants(
    @Id() id: string,
    @Body() body: GenerateVariantsDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.variants.generate(id, body.combinations, actor));
  }

  @Post(':id/variants/bulk')
  @HttpCode(200)
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Make the same change to several variants, all or none' })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async updateVariants(
    @Id() id: string,
    @Body() { variants, ...changes }: BulkUpdateVariantsDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.variants.updateMany(id, variants, changes, actor.id));
  }

  @Patch(':id/variants/:variantId')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Edit, disable or enable a variant' })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async updateVariant(
    @Id() id: string,
    @VariantId() variantId: string,
    @Body() body: UpdateVariantDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.variants.update(id, variantId, body, actor.id));
  }

  @Delete(':id/variants/:variantId')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({
    summary: 'Delete a variant without stock',
    description: '409 VARIANT_HAS_STOCK. Disable it to stop selling it and keep the stock.',
  })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async removeVariant(
    @Id() id: string,
    @VariantId() variantId: string,
    @Query() query: VersionDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(await this.variants.remove(id, variantId, query.version, actor.id));
  }

  @Put(':id/variants/:variantId/images')
  @RequirePermissions(Permission.CATALOG_MANAGE)
  @ApiOperation({ summary: 'Choose the gallery images that show a variant' })
  @ApiEnvelopeResponse(ProductDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async setVariantImages(
    @Id() id: string,
    @VariantId() variantId: string,
    @Body() body: ReplaceVariantImagesDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<ProductDto> {
    return toProductDto(
      await this.variants.setImages(
        id,
        { id: variantId, version: body.version },
        body.imageIds,
        body.sameValueId,
        actor.id,
      ),
    );
  }
}
