import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { StoreCategoryDetailDto, StoreCategoryDto } from '../dto/store-category.dto';
import {
  SitemapDto,
  StoreProductDto,
  StoreProductListDto,
  StoreProductsQueryDto,
  SuggestionsDto,
  SuggestQueryDto,
} from '../dto/store-product.dto';
import { StoreCategoriesService } from '../services/store-categories.service';
import { StoreListingService } from '../services/store-listing.service';
import { StoreProductsService } from '../services/store-products.service';

/** Availability may be this old in a browser; it is checked again in the cart and at checkout. */
const BROWSER_CACHE = 'public, max-age=30';

/** The published catalog. Only what customers may see: no drafts, no stock numbers. */
@ApiTags('store')
@Controller('store')
export class StoreCatalogController {
  constructor(
    private readonly categories: StoreCategoriesService,
    private readonly listing: StoreListingService,
    private readonly products: StoreProductsService,
  ) {}

  @Get('categories')
  @Header('Cache-Control', BROWSER_CACHE)
  @ApiOperation({ summary: 'Visible categories, each parent before its children' })
  @ApiEnvelopeArrayResponse(StoreCategoryDto)
  @ApiErrorResponses(429)
  listCategories(): Promise<StoreCategoryDto[]> {
    return this.categories.list();
  }

  @Get('categories/:slug')
  @Header('Cache-Control', BROWSER_CACHE)
  @ApiOperation({ summary: 'One category with its ancestors and subcategories' })
  @ApiEnvelopeResponse(StoreCategoryDetailDto)
  @ApiErrorResponses(404, 429)
  getCategory(@Param('slug') slug: string): Promise<StoreCategoryDetailDto> {
    return this.categories.get(slug);
  }

  @Get('products')
  @Header('Cache-Control', BROWSER_CACHE)
  @ApiOperation({
    summary: 'Products of a category, a search or the whole store, with filters and counts',
    description:
      'All filters must hold for one and the same variant. Unknown attributes and values are ignored.',
  })
  @ApiQuery({
    name: 'filters',
    required: false,
    style: 'deepObject',
    explode: true,
    schema: { type: 'object', additionalProperties: { type: 'string' } },
    description:
      'By attribute code: value codes separated by commas (filters[color]=navy,red), or a range for RANGE attributes (filters[volume]=50-100, 50- or -100)',
  })
  @ApiEnvelopeResponse(StoreProductListDto)
  @ApiErrorResponses(400, 404, 429)
  listProducts(@Query() query: StoreProductsQueryDto): Promise<StoreProductListDto> {
    return this.listing.list(query);
  }

  @Get('products/:slug')
  @Header('Cache-Control', BROWSER_CACHE)
  @ApiOperation({ summary: 'A product with its variants, pictures and specifications' })
  @ApiEnvelopeResponse(StoreProductDto)
  @ApiErrorResponses(404, 429)
  getProduct(@Param('slug') slug: string): Promise<StoreProductDto> {
    return this.products.get(slug);
  }

  @Get('search/suggest')
  @Header('Cache-Control', BROWSER_CACHE)
  @ApiOperation({ summary: 'Categories and products while typing, in English or Urdu' })
  @ApiEnvelopeResponse(SuggestionsDto)
  @ApiErrorResponses(400, 429)
  suggest(@Query() { q }: SuggestQueryDto): Promise<SuggestionsDto> {
    return this.listing.suggest(q);
  }

  @Get('sitemap')
  @Header('Cache-Control', BROWSER_CACHE)
  @ApiOperation({ summary: 'Slugs of every public category and product' })
  @ApiEnvelopeResponse(SitemapDto)
  @ApiErrorResponses(429)
  sitemap(): Promise<SitemapDto> {
    return this.products.sitemap();
  }
}
