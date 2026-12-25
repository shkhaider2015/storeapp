import { Module } from '@nestjs/common';
import { AdminAuditLogsController } from './controllers/admin-audit-logs.controller';
import { AuditLogQueryService } from './services/audit-log-query.service';

/** Audit log viewer and export (api only). Writing audit entries is core/audit. */
@Module({
  controllers: [AdminAuditLogsController],
  providers: [AuditLogQueryService],
})
export class AuditViewerModule {}
