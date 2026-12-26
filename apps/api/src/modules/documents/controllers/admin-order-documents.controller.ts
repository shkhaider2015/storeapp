import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import { OrderDocument, Permission } from '@storeapp/shared';
import { CurrentStaff, RequireAnyPermission } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { ApiErrorResponses } from '../../../core/swagger/api-responses.decorator';
import { DocumentQueryDto } from '../dto/document.dto';
import { DocumentAccessService } from '../services/document-access.service';

const DESCRIPTION =
  'From what the order says now, in English or Urdu. 409 DOCUMENT_NOT_AVAILABLE before the ' +
  'order is confirmed and once it is cancelled. Without orders.view: only orders the caller ' +
  'packs. 503 when it could not be made in time.';

/** Papers of an order (docs/05-api.md "Orders"). */
@ApiTags('admin: orders')
@Controller('admin/orders/:id/documents')
export class AdminOrderDocumentsController {
  constructor(private readonly documents: DocumentAccessService) {}

  @Get('invoice')
  @RequireAnyPermission(Permission.ORDERS_VIEW, Permission.FULFILLMENT_PACK)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'The invoice, to print', description: DESCRIPTION })
  @ApiProduces('application/pdf')
  @ApiResponse({ status: 200, description: 'The PDF' })
  @ApiErrorResponses(400, 401, 403, 404, 409, 503)
  invoice(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DocumentQueryDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<StreamableFile> {
    return this.file(id, OrderDocument.INVOICE, query, staff);
  }

  @Get('packing-slip')
  @RequireAnyPermission(Permission.ORDERS_VIEW, Permission.FULFILLMENT_PACK)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'The packing slip, without prices', description: DESCRIPTION })
  @ApiProduces('application/pdf')
  @ApiResponse({ status: 200, description: 'The PDF' })
  @ApiErrorResponses(400, 401, 403, 404, 409, 503)
  packingSlip(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DocumentQueryDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<StreamableFile> {
    return this.file(id, OrderDocument.PACKING_SLIP, query, staff);
  }

  private async file(
    orderId: string,
    document: OrderDocument,
    { lang }: DocumentQueryDto,
    staff: AuthenticatedStaff,
  ): Promise<StreamableFile> {
    const { body, orderNumber } = await this.documents.get(
      { orderId, document, locale: lang },
      staff,
    );
    return new StreamableFile(body, {
      type: 'application/pdf',
      disposition: `inline; filename="${document}-${orderNumber}-${lang}.pdf"`,
    });
  }
}
