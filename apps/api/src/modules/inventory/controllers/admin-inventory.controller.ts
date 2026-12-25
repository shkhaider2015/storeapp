import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ActorType, Permission } from '@storeapp/shared';
import { CurrentStaff, RequirePermissions } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { type CursorPage, type Paginated } from '../../../core/http/paginated';
import { Idempotent } from '../../../core/idempotency/idempotent.decorator';
import {
  ApiCursorPageResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../core/swagger/api-responses.decorator';
import {
  AdjustStockDto,
  InventoryItemDto,
  InventoryListQueryDto,
  InventoryMovementDto,
  MovementListQueryDto,
} from '../dto/inventory.dto';
import { InventoryQueryService } from '../services/inventory-query.service';
import { InventoryService } from '../services/inventory.service';

/** Stock levels, movement history and manual adjustments. */
@ApiTags('admin: inventory')
@Controller('admin/inventory')
export class AdminInventoryController {
  constructor(
    private readonly inventory: InventoryService,
    private readonly query: InventoryQueryService,
  ) {}

  @Get()
  @RequirePermissions(Permission.INVENTORY_VIEW)
  @ApiOperation({
    summary: 'Variants with their stock',
    description: 'By product name; archived products are left out.',
  })
  @ApiPaginatedResponse(InventoryItemDto)
  @ApiErrorResponses(400, 401, 403)
  list(@Query() query: InventoryListQueryDto): Promise<Paginated<InventoryItemDto>> {
    return this.query.list(query);
  }

  @Get(':variantId/movements')
  @RequirePermissions(Permission.INVENTORY_VIEW)
  @ApiOperation({ summary: 'Stock changes of a variant, newest first' })
  @ApiCursorPageResponse(InventoryMovementDto)
  @ApiErrorResponses(400, 401, 403, 404)
  movements(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Query() query: MovementListQueryDto,
  ): Promise<CursorPage<InventoryMovementDto>> {
    return this.query.movements(variantId, query.limit, query.cursor);
  }

  @Post('adjustments')
  @Idempotent()
  @RequirePermissions(Permission.INVENTORY_ADJUST)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'New for every adjustment; repeating a request with the same key changes nothing',
  })
  @ApiOperation({
    summary: 'Correct the stock or write off damaged units',
    description: '409 INSUFFICIENT_STOCK when it would go below zero; `details` has what is left.',
  })
  @ApiEnvelopeResponse(InventoryItemDto, 201)
  @ApiErrorResponses(400, 401, 403, 404, 409, 422)
  async adjust(
    @Body() body: AdjustStockDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<InventoryItemDto> {
    await this.inventory.adjust(body, { type: ActorType.STAFF, id: actor.id });
    return this.query.get(body.variantId);
  }
}
