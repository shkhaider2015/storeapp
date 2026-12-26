import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AdminCancelReason, PaymentMethod, Permission } from '@storeapp/shared';
import { CurrentStaff, RequirePermissions } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { AppConfig } from '../../../core/config/app-config.service';
import { DomainError } from '../../../core/http/domain-error';
import { Paginated } from '../../../core/http/paginated';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../core/swagger/api-responses.decorator';
import { CourierOptionDto, toCourierOptionDto } from '../../couriers/dto/courier.dto';
import { CouriersService } from '../../couriers/services/couriers.service';
import {
  AddOrderNoteDto,
  AdminCancelOrderDto,
  AdminOrderDto,
  AdminOrderSearchDto,
  AdminOrderSummaryDto,
  AdminTimelineEntryDto,
  ConfirmOrderDto,
  HoldOrderDto,
  OrderNoteDto,
  QueueCountsDto,
  ReleaseHoldDto,
  toAdminOrderDto,
  toAdminOrderSummaryDto,
  toAdminTimelineEntryDto,
  toOrderNoteDto,
  toQueueCountsDto,
} from '../dto/admin-order.dto';
import {
  EditOrderDto,
  OrderEditPreviewDto,
  OrderEditRequestDto,
  toOrderEditPreviewDto,
} from '../dto/order-edit.dto';
import { AdminOrderActionsService } from '../services/admin-order-actions.service';
import { AdminOrderQueryService } from '../services/admin-order-query.service';
import { OrderEditService } from '../services/order-edit.service';

/** Order administration for ADMIN (docs/05-api.md "Orders", docs/11-workflows.md §4, §6). */
@ApiTags('admin: orders')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(
    private readonly orders: AdminOrderQueryService,
    private readonly actions: AdminOrderActionsService,
    private readonly edits: OrderEditService,
    private readonly couriers: CouriersService,
    private readonly config: AppConfig,
  ) {}

  @Post('search')
  @HttpCode(200)
  @RequirePermissions(Permission.ORDERS_VIEW)
  @ApiOperation({
    summary: 'Orders, the newest first',
    description: 'A POST: the search may be a phone number, which stays out of addresses and logs.',
  })
  @ApiPaginatedResponse(AdminOrderSummaryDto)
  @ApiErrorResponses(400, 401, 403)
  async search(@Body() query: AdminOrderSearchDto): Promise<Paginated<AdminOrderSummaryDto>> {
    const { items, meta } = await this.orders.list(query);
    return new Paginated(items.map(toAdminOrderSummaryDto), meta);
  }

  @Get('queue-counts')
  @RequirePermissions(Permission.ORDERS_VIEW)
  @ApiOperation({ summary: 'How many orders wait to be confirmed, on hold or for a payment' })
  @ApiEnvelopeResponse(QueueCountsDto)
  @ApiErrorResponses(401, 403)
  async queueCounts(): Promise<QueueCountsDto> {
    return toQueueCountsDto(await this.orders.queueCounts());
  }

  @Get(':id')
  @RequirePermissions(Permission.ORDERS_VIEW)
  @ApiOperation({ summary: 'One order with everything staff need, customer data included' })
  @ApiEnvelopeResponse(AdminOrderDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<AdminOrderDto> {
    return this.detail(id);
  }

  @Get(':id/timeline')
  @RequirePermissions(Permission.ORDERS_VIEW)
  @ApiOperation({ summary: 'Status changes, edits and notes, the oldest first' })
  @ApiEnvelopeArrayResponse(AdminTimelineEntryDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async timeline(@Param('id', ParseUUIDPipe) id: string): Promise<AdminTimelineEntryDto[]> {
    return (await this.orders.timeline(id)).map(toAdminTimelineEntryDto);
  }

  @Get(':id/courier-options')
  @RequirePermissions(Permission.ORDERS_CONFIRM)
  @ApiOperation({
    summary: 'Which couriers can take the order to its city',
    description: 'Only SERVED couriers can be chosen; the API refuses the others too.',
  })
  @ApiEnvelopeArrayResponse(CourierOptionDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async courierOptions(@Param('id', ParseUUIDPipe) id: string): Promise<CourierOptionDto[]> {
    const order = await this.orders.get(id);
    const cod = order.paymentMethod === PaymentMethod.COD;
    return (await this.couriers.options(order.shipCityId, cod)).map(toCourierOptionDto);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePermissions(Permission.ORDERS_CONFIRM)
  @ApiOperation({
    summary: 'Confirm the order with a courier',
    description:
      'The courier must serve the city (COD included for COD orders), a blocked phone cannot ' +
      'pay cash on delivery, and an order that needs a review takes orders.confirm_flagged ' +
      'and a note.',
  })
  @ApiEnvelopeResponse(AdminOrderDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ConfirmOrderDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<AdminOrderDto> {
    await this.actions.confirm(id, body, staff);
    return this.detail(id);
  }

  @Post(':id/edit-preview')
  @HttpCode(200)
  @RequirePermissions(Permission.ORDERS_EDIT)
  @ApiOperation({
    summary: 'What an edit would do, without doing it',
    description:
      'New totals, the balance, whether the order goes back to be picked, and what staff ' +
      'must still decide. Rules per status: docs/11-workflows.md §6.',
  })
  @ApiEnvelopeResponse(OrderEditPreviewDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async preview(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: OrderEditRequestDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<OrderEditPreviewDto> {
    return toOrderEditPreviewDto(await this.edits.preview(id, body, staff));
  }

  @Patch(':id')
  @RequirePermissions(Permission.ORDERS_EDIT)
  @ApiOperation({
    summary: 'Edit the order',
    description:
      'Contact, address, items, delivery fee and discounts (a staff discount takes ' +
      'orders.edit_discount). 409 when a decision is missing: the coupon minimum ' +
      '(DISCOUNT_DECISION_REQUIRED), a paid order that costs more (BALANCE_DECISION_REQUIRED), ' +
      'a courier for the new city (COURIER_NOT_SERVICEABLE). When the order is booked the ' +
      'courier has to agree first (BOOKING_IN_PROGRESS, COURIER_REQUEST_FAILED).',
  })
  @ApiEnvelopeResponse(AdminOrderDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async edit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: EditOrderDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<AdminOrderDto> {
    await this.edits.apply(id, body, staff);
    return this.detail(id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions(Permission.ORDERS_CANCEL)
  @ApiOperation({
    summary: 'Cancel the order (before the handover)',
    description:
      'Stock comes back and the coupon can be used again. A paid order stays PAID until its ' +
      'refund. A booked courier is asked first: 409 COURIER_REQUEST_FAILED when it refuses, ' +
      'unless `force`.',
  })
  @ApiEnvelopeResponse(AdminOrderDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AdminCancelOrderDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<AdminOrderDto> {
    if ((body.reasonCode === AdminCancelReason.OTHER || body.force) && !body.note) {
      throw DomainError.invalidField('note', 'isNotEmpty', 'Say why');
    }
    await this.actions.cancel(id, body, staff);
    return this.detail(id);
  }

  @Post(':id/hold')
  @HttpCode(200)
  @RequirePermissions(Permission.ORDERS_HOLD)
  @ApiOperation({ summary: 'Put the order on hold, with why' })
  @ApiEnvelopeResponse(AdminOrderDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async hold(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: HoldOrderDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<AdminOrderDto> {
    await this.actions.hold(id, body, staff);
    return this.detail(id);
  }

  @Post(':id/release-hold')
  @HttpCode(200)
  @RequirePermissions(Permission.ORDERS_HOLD)
  @ApiOperation({
    summary: 'Release the hold: the order goes on where it stopped',
    description: '409 FULFILLMENT_ISSUE_OPEN while an item that could not be picked is undecided.',
  })
  @ApiEnvelopeResponse(AdminOrderDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async release(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReleaseHoldDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<AdminOrderDto> {
    await this.actions.release(id, body, staff);
    return this.detail(id);
  }

  @Post(':id/notes')
  @RequirePermissions(Permission.ORDERS_VIEW)
  @ApiOperation({
    summary: 'Write a note or log a confirmation call',
    description: 'CALL_UNREACHABLE adds the UNREACHABLE risk signal and counts for the phone.',
  })
  @ApiEnvelopeResponse(OrderNoteDto, 201)
  @ApiErrorResponses(400, 401, 403, 404)
  async addNote(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AddOrderNoteDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<OrderNoteDto> {
    return toOrderNoteDto(await this.actions.addNote(id, body, staff));
  }

  @Post(':id/resend-tracking')
  @HttpCode(202)
  @RequirePermissions(Permission.ORDERS_EDIT)
  @ApiOperation({
    summary: 'Text the tracking link to the contact phone again',
    description: 'At most once a minute per number (429 with the seconds to wait).',
  })
  @ApiResponse({ status: 202, description: 'Queued' })
  @ApiErrorResponses(400, 401, 403, 404, 409, 429)
  async resendTracking(@Param('id', ParseUUIDPipe) id: string): Promise<null> {
    await this.actions.resendTracking(await this.orders.get(id));
    return null;
  }

  private async detail(id: string): Promise<AdminOrderDto> {
    return toAdminOrderDto(await this.orders.detail(id), this.config.get('WEB_BASE_URL'));
  }
}
