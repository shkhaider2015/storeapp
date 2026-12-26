import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@storeapp/shared';
import { CurrentStaff, RequirePermissions } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import {
  OrderFulfillmentDto,
  ResolveIssueDto,
  toOrderFulfillmentDto,
} from '../dto/fulfillment.dto';
import { FulfillmentQueryService } from '../services/fulfillment-query.service';
import { IssueResolutionService } from '../services/issue-resolution.service';

/** The warehouse's side of one order, for ADMIN (docs/11-workflows.md §5). */
@ApiTags('admin: orders')
@Controller('admin/orders/:id')
export class AdminOrderFulfillmentController {
  constructor(
    private readonly query: FulfillmentQueryService,
    private readonly issues: IssueResolutionService,
  ) {}

  @Get('fulfillment')
  @RequirePermissions(Permission.ORDERS_VIEW)
  @ApiOperation({ summary: 'Tasks, issues and shipments of the order' })
  @ApiEnvelopeResponse(OrderFulfillmentDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async fulfillment(@Param('id', ParseUUIDPipe) id: string): Promise<OrderFulfillmentDto> {
    return toOrderFulfillmentDto(await this.query.ofOrder(id));
  }

  @Post('issues/:issueId/resolve')
  @HttpCode(200)
  @RequirePermissions(Permission.ORDERS_HOLD)
  @ApiOperation({
    summary: 'Decide about a line that could not be picked',
    description:
      'FOUND goes on. SUBSTITUTED and LINE_CANCELLED edit the order (orders.edit; 409 when a ' +
      'decision about the coupon or the balance is missing). WAIT_FOR_RESTOCK leaves it on hold ' +
      'with a note. ORDER_CANCELLED takes orders.cancel.',
  })
  @ApiEnvelopeResponse(OrderFulfillmentDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('issueId', ParseUUIDPipe) issueId: string,
    @Body() body: ResolveIssueDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<OrderFulfillmentDto> {
    await this.issues.resolve(id, issueId, body, staff);
    return this.fulfillment(id);
  }
}
