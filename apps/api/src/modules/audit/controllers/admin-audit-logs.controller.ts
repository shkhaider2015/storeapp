import { Controller, Get, Header, Param, Query, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Permission } from '@storeapp/shared';
import { Readable } from 'node:stream';
import { Audit } from '../../../core/audit/audit.decorator';
import { RequirePermissions } from '../../../core/auth/auth.decorators';
import { type CursorPage } from '../../../core/http/paginated';
import {
  ApiCursorPageResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import {
  AuditLogDetailDto,
  AuditLogFiltersDto,
  AuditLogIdParamDto,
  AuditLogListQueryDto,
  AuditLogSummaryDto,
} from '../dto/audit-log.dto';
import { AuditLogQueryService } from '../services/audit-log-query.service';

/** Audit log viewer (SUPER_ADMIN only, docs/05-api.md). */
@ApiTags('admin: audit')
@Controller('admin/audit-logs')
export class AdminAuditLogsController {
  constructor(private readonly logs: AuditLogQueryService) {}

  @Get()
  @RequirePermissions(Permission.AUDIT_VIEW)
  @ApiOperation({ summary: 'Audit entries, newest first (cursor pagination)' })
  @ApiCursorPageResponse(AuditLogSummaryDto)
  @ApiErrorResponses(400, 401, 403)
  list(@Query() query: AuditLogListQueryDto): Promise<CursorPage<AuditLogSummaryDto>> {
    const { cursor, limit, ...filters } = query;
    return this.logs.list(filters, limit, cursor);
  }

  @Get('export')
  @RequirePermissions(Permission.AUDIT_EXPORT)
  @Audit('audit.export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Export matching entries as CSV',
    description:
      'At most 100,000 rows (400 EXPORT_TOO_LARGE above that). Times in UTC and Asia/Karachi.',
  })
  @ApiProduces('text/csv')
  @ApiResponse({ status: 200, description: 'CSV file', schema: { type: 'string' } })
  @ApiErrorResponses(400, 401, 403)
  async export(@Query() filters: AuditLogFiltersDto): Promise<StreamableFile> {
    await this.logs.assertExportable(filters);
    const date = new Date().toISOString().slice(0, 10);
    return new StreamableFile(Readable.from(this.logs.exportCsv(filters)), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="audit-logs-${date}.csv"`,
    });
  }

  @Get(':id')
  @RequirePermissions(Permission.AUDIT_VIEW)
  @ApiOperation({ summary: 'One entry with before/after snapshots and the diff' })
  @ApiEnvelopeResponse(AuditLogDetailDto)
  @ApiErrorResponses(400, 401, 403, 404)
  get(@Param() params: AuditLogIdParamDto): Promise<AuditLogDetailDto> {
    return this.logs.get(params.id);
  }
}
