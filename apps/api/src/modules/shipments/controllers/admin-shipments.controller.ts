import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Permission } from '@storeapp/shared';
import { CurrentStaff, RequirePermissions } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { Paginated } from '../../../core/http/paginated';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../core/swagger/api-responses.decorator';
import {
  CancelShipmentDto,
  RetryBookingDto,
  ShipmentDto,
  ShipmentQueryDto,
  ShipmentSummaryDto,
  toShipmentDto,
  toShipmentSummaryDto,
} from '../dto/shipment.dto';
import { ShipmentAdminService } from '../services/shipment-admin.service';
import { ShipmentQueryService } from '../services/shipment-query.service';

/** Courier bookings (docs/05-api.md "Shipments and couriers"). */
@ApiTags('admin: shipments')
@Controller('admin/shipments')
export class AdminShipmentsController {
  constructor(
    private readonly shipments: ShipmentQueryService,
    private readonly admin: ShipmentAdminService,
  ) {}

  @Get()
  @RequirePermissions(Permission.SHIPMENTS_VIEW)
  @ApiOperation({
    summary: 'Shipments, the newest first',
    description:
      '`bookingFailed=true` is the list of failed bookings. Without shipments.manage: only ' +
      'those the caller booked or is packing.',
  })
  @ApiPaginatedResponse(ShipmentSummaryDto)
  @ApiErrorResponses(400, 401, 403)
  async list(
    @Query() query: ShipmentQueryDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<Paginated<ShipmentSummaryDto>> {
    const { items, meta } = await this.shipments.list(query, staff);
    return new Paginated(items.map(toShipmentSummaryDto), meta);
  }

  @Get(':id')
  @RequirePermissions(Permission.SHIPMENTS_VIEW)
  @ApiOperation({ summary: 'One shipment with its parcels' })
  @ApiEnvelopeResponse(ShipmentDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async get(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<ShipmentDto> {
    return toShipmentDto(await this.shipments.get(id, staff));
  }

  @Get(':id/label')
  @RequirePermissions(Permission.SHIPMENTS_VIEW)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: "The courier's label, to print" })
  @ApiProduces('application/pdf', 'application/octet-stream')
  @ApiResponse({ status: 200, description: 'The file as the courier sent it' })
  @ApiErrorResponses(400, 401, 403, 404)
  async label(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<StreamableFile> {
    const { body, format, trackingNumber } = await this.shipments.label(id, staff);
    const pdf = format === 'PDF';
    return new StreamableFile(body, {
      type: pdf ? 'application/pdf' : 'application/octet-stream',
      disposition: `${pdf ? 'inline' : 'attachment'}; filename="label-${safe(trackingNumber)}.${safe(format.toLowerCase())}"`,
    });
  }

  @Post(':id/retry-booking')
  @HttpCode(202)
  @RequirePermissions(Permission.SHIPMENTS_MANAGE)
  @ApiOperation({
    summary: 'Try a failed booking again, maybe with another courier',
    description:
      'With the address and the amount the order has now. Runs in the worker: the shipment is ' +
      'PENDING_BOOKING until the courier has answered.',
  })
  @ApiEnvelopeResponse(ShipmentDto, 202)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async retry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RetryBookingDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<ShipmentDto> {
    await this.admin.retry(id, body.courierId, staff);
    return toShipmentDto(await this.shipments.view(id));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions(Permission.SHIPMENTS_MANAGE)
  @ApiOperation({
    summary: 'Cancel a booking before the handover',
    description:
      'The courier is asked first (409 COURIER_REQUEST_FAILED when it refuses). The order stays, ' +
      'and goes back to its packer to be booked again.',
  })
  @ApiEnvelopeResponse(ShipmentDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CancelShipmentDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<ShipmentDto> {
    await this.admin.cancel(id, body, staff);
    return toShipmentDto(await this.shipments.view(id));
  }
}

/** Couriers choose these: nothing that could end the header. */
function safe(text: string): string {
  return text.replace(/[^A-Za-z0-9_-]/g, '');
}
