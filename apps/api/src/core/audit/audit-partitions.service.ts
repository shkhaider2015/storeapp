import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Months of audit_logs partitions kept ready ahead of the current month. */
export const AUDIT_PARTITION_MONTHS_AHEAD = 3;

interface PartitionResult {
  created: string[];
  skipped: string[];
}

/**
 * Creates the monthly audit_logs partitions ahead of time through the
 * ensure_audit_log_partitions() database function, which runs with the owner's rights
 * (the app role has no DDL). Rows that arrive before their partition exists land in
 * audit_logs_default; a month whose rows are already there is skipped and reported.
 */
@Injectable()
export class AuditPartitionService {
  private readonly logger = new Logger(AuditPartitionService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async ensurePartitions(monthsAhead = AUDIT_PARTITION_MONTHS_AHEAD): Promise<PartitionResult> {
    const rows = (await this.dataSource.query(
      'SELECT partition_name, was_created FROM ensure_audit_log_partitions($1)',
      [monthsAhead],
    )) as { partition_name: string; was_created: boolean }[];
    const result: PartitionResult = {
      created: rows.filter((r) => r.was_created).map((r) => r.partition_name),
      skipped: rows.filter((r) => !r.was_created).map((r) => r.partition_name),
    };
    if (result.created.length)
      this.logger.log({ created: result.created }, 'Audit partitions created');
    if (result.skipped.length) {
      // Rows for these months are in the default partition: needs a manual move.
      this.logger.error({ skipped: result.skipped }, 'Audit partitions skipped');
    }
    return result;
  }
}
