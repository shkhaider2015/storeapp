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
import { CurrentStaff, RequirePermissions } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { VersionDto } from '../../../core/http/fields';
import { PageQueryDto } from '../../../core/http/page-query.dto';
import { Paginated } from '../../../core/http/paginated';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../core/swagger/api-responses.decorator';
import {
  CouponDto,
  CouponListQueryDto,
  CouponRedemptionDto,
  CouponSummaryDto,
  CreateCouponDto,
  toCouponDto,
  toCouponRedemptionDto,
  toCouponSummaryDto,
  UpdateCouponDto,
} from '../dto/coupon.dto';
import { CouponsService } from '../services/coupons.service';

@ApiTags('admin: coupons')
@Controller('admin/coupons')
@RequirePermissions(Permission.COUPONS_MANAGE)
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  @ApiOperation({ summary: 'Coupons, newest first' })
  @ApiPaginatedResponse(CouponSummaryDto)
  @ApiErrorResponses(400, 401, 403)
  async list(@Query() query: CouponListQueryDto): Promise<Paginated<CouponSummaryDto>> {
    const { items, meta } = await this.coupons.list(query);
    return new Paginated(items.map(toCouponSummaryDto), meta);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One coupon with what it is limited to' })
  @ApiEnvelopeResponse(CouponDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<CouponDto> {
    return toCouponDto(await this.coupons.get(id));
  }

  @Get(':id/redemptions')
  @ApiOperation({ summary: 'Orders that used the coupon, newest first' })
  @ApiPaginatedResponse(CouponRedemptionDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async redemptions(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PageQueryDto,
  ): Promise<Paginated<CouponRedemptionDto>> {
    const { items, meta } = await this.coupons.redemptions(id, query);
    return new Paginated(items.map(toCouponRedemptionDto), meta);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a coupon',
    description: 'An order takes one coupon. The code and the type cannot change later.',
  })
  @ApiEnvelopeResponse(CouponDto, 201)
  @ApiErrorResponses(400, 401, 403, 409)
  async create(
    @Body() body: CreateCouponDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<CouponDto> {
    return toCouponDto(await this.coupons.create(body, actor.id));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit a coupon',
    description: 'Applies to carts at once. Orders already placed keep their discount.',
  })
  @ApiEnvelopeResponse(CouponDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateCouponDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<CouponDto> {
    return toCouponDto(await this.coupons.update(id, body, actor.id));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a coupon; its redemptions are kept' })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() { version }: VersionDto,
  ): Promise<void> {
    await this.coupons.remove(id, version);
  }
}
