import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { type AuditActorType, BUSINESS_TZ, ErrorCode, Limits } from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { CursorPage } from '../../../core/http/paginated';

export interface AuditLogFilters {
  actorType?: AuditActorType;
  actorId?: string;
  entityType?: string;
  entityId?: string;
  action?: string;
  /** Inclusive lower bound (UTC instant). */
  from?: Date;
  /** Exclusive upper bound (UTC instant). */
  to?: Date;
}

export interface AuditLogSummary {
  id: string;
  createdAt: Date;
  actorType: string;
  actorId: string | null;
  /** Staff name, resolved for staff actors. */
  actorName: string | null;
  actorRoles: string[];
  action: string;
  entityType: string | null;
  entityId: string | null;
  ip: string | null;
  requestId: string | null;
}

export interface AuditLogDetail extends AuditLogSummary {
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  diff: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  userAgent: string | null;
}

interface Row {
  id: string;
  created_at: Date;
  /** created_at as text with microseconds, for an exact cursor. */
  created_at_key: string;
  actor_type: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_roles: string[];
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  ip: string | null;
  request_id: string | null;
}

const SUMMARY_COLUMNS = `
  a.id::text AS id, a.created_at, a.created_at::text AS created_at_key,
  a.actor_type, a.actor_id, s.full_name AS actor_name, a.actor_roles,
  a.action, a.entity_type, a.entity_id, host(a.ip) AS ip, a.request_id`;

// Reads staff names for display only; audit rows keep the actor id either way.
const FROM = `
  FROM audit_logs a
  LEFT JOIN staff_users s ON a.actor_type = 'STAFF' AND s.id = a.actor_id`;

interface Cursor {
  t: string;
  id: string;
}

const CURSOR_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?\+00$/;

/**
 * Read side of the audit log (SUPER_ADMIN: `audit.view`, `audit.export`). Newest first,
 * with keyset (cursor) pagination on (created_at, id), since the table is large and
 * partitioned by month; date filters prune partitions.
 */
@Injectable()
export class AuditLogQueryService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async list(
    filters: AuditLogFilters,
    limit: number,
    cursor?: string,
  ): Promise<CursorPage<AuditLogSummary>> {
    const { where, params } = this.where(filters);
    if (cursor) {
      const c = decodeCursor(cursor);
      params.push(c.t, c.id);
      where.push(
        `(a.created_at, a.id) < ($${params.length - 1}::timestamptz, $${params.length}::bigint)`,
      );
    }
    params.push(limit + 1);
    const rows = (await this.dataSource.query(
      `SELECT ${SUMMARY_COLUMNS} ${FROM}
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $${params.length}`,
      params,
    )) as Row[];
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const next =
      rows.length > limit && last ? encodeCursor({ t: last.created_at_key, id: last.id }) : null;
    return new CursorPage(page.map(toSummary), next);
  }

  async get(id: string): Promise<AuditLogDetail> {
    const rows = (await this.dataSource.query(
      `SELECT ${SUMMARY_COLUMNS}, a.before, a.after, a.diff, a.metadata, a.user_agent ${FROM}
        WHERE a.id = $1`,
      [id],
    )) as (Row & {
      before: Record<string, unknown> | null;
      after: Record<string, unknown> | null;
      diff: Record<string, unknown> | null;
      metadata: Record<string, unknown>;
      user_agent: string | null;
    })[];
    const row = rows[0];
    if (!row) throw DomainError.notFound('Audit entry not found');
    return {
      ...toSummary(row),
      before: row.before,
      after: row.after,
      diff: row.diff,
      metadata: row.metadata,
      userAgent: row.user_agent,
    };
  }

  /** Refuses exports above AUDIT_EXPORT_MAX_ROWS before any data is sent. */
  async assertExportable(filters: AuditLogFilters): Promise<void> {
    const { where, params } = this.where(filters);
    params.push(Limits.AUDIT_EXPORT_MAX_ROWS + 1);
    const [{ n }] = (await this.dataSource.query(
      `SELECT count(*)::int AS n FROM (SELECT 1 FROM audit_logs a
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''} LIMIT $${params.length}) x`,
      params,
    )) as [{ n: number }];
    if (n > Limits.AUDIT_EXPORT_MAX_ROWS) {
      throw new DomainError(
        ErrorCode.EXPORT_TOO_LARGE,
        `More than ${Limits.AUDIT_EXPORT_MAX_ROWS} entries match. Narrow the filters or the date range.`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /** CSV lines (header first), read in batches; times in UTC and Asia/Karachi. */
  async *exportCsv(filters: AuditLogFilters): AsyncGenerator<string> {
    yield csvLine([
      'id',
      'created_at_utc',
      'created_at_karachi',
      'actor_type',
      'actor_id',
      'actor_name',
      'actor_roles',
      'action',
      'entity_type',
      'entity_id',
      'ip',
      'request_id',
      'diff',
    ]);
    let cursor: Cursor | null = null;
    let sent = 0;
    const batch = 1000;
    while (sent < Limits.AUDIT_EXPORT_MAX_ROWS) {
      const { where, params } = this.where(filters);
      if (cursor) {
        params.push(cursor.t, cursor.id);
        where.push(
          `(a.created_at, a.id) < ($${params.length - 1}::timestamptz, $${params.length}::bigint)`,
        );
      }
      params.push(BUSINESS_TZ, Math.min(batch, Limits.AUDIT_EXPORT_MAX_ROWS - sent));
      const rows = (await this.dataSource.query(
        `SELECT ${SUMMARY_COLUMNS},
                to_char(a.created_at AT TIME ZONE $${params.length - 1}, 'YYYY-MM-DD HH24:MI:SS') AS created_at_local,
                a.diff
           ${FROM}
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY a.created_at DESC, a.id DESC
          LIMIT $${params.length}`,
        params,
      )) as (Row & { created_at_local: string; diff: unknown })[];
      for (const r of rows) {
        yield csvLine([
          r.id,
          r.created_at.toISOString(),
          r.created_at_local,
          r.actor_type,
          r.actor_id,
          r.actor_name,
          r.actor_roles.join('|'),
          r.action,
          r.entity_type,
          r.entity_id,
          r.ip,
          r.request_id,
          r.diff == null ? null : JSON.stringify(r.diff),
        ]);
      }
      sent += rows.length;
      const last = rows[rows.length - 1];
      if (!last || rows.length < batch) break;
      cursor = { t: last.created_at_key, id: last.id };
    }
  }

  private where(filters: AuditLogFilters): { where: string[]; params: unknown[] } {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: (p: string) => string, value: unknown) => {
      params.push(value);
      where.push(sql(`$${params.length}`));
    };
    if (filters.actorType) add((p) => `a.actor_type = ${p}`, filters.actorType);
    if (filters.actorId) add((p) => `a.actor_id = ${p}::uuid`, filters.actorId);
    if (filters.entityType) add((p) => `a.entity_type = ${p}`, filters.entityType);
    if (filters.entityId) add((p) => `a.entity_id = ${p}`, filters.entityId);
    if (filters.action) add((p) => `a.action = ${p}`, filters.action);
    if (filters.from) add((p) => `a.created_at >= ${p}`, filters.from);
    if (filters.to) add((p) => `a.created_at < ${p}`, filters.to);
    return { where, params };
  }
}

function toSummary(r: Row): AuditLogSummary {
  return {
    id: r.id,
    createdAt: r.created_at,
    actorType: r.actor_type,
    actorId: r.actor_id,
    actorName: r.actor_name,
    actorRoles: r.actor_roles,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    ip: r.ip,
    requestId: r.request_id,
  };
}

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export function decodeCursor(value: string): Cursor {
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<Cursor>;
    if (
      typeof parsed.t === 'string' &&
      CURSOR_TIME.test(parsed.t) &&
      typeof parsed.id === 'string' &&
      /^\d{1,19}$/.test(parsed.id)
    ) {
      return { t: parsed.t, id: parsed.id };
    }
  } catch {
    // fall through
  }
  throw new DomainError(ErrorCode.VALIDATION_FAILED, 'Invalid cursor', HttpStatus.BAD_REQUEST, [
    { field: 'cursor', message: 'Use the nextCursor value from the previous page' },
  ]);
}

/** One CSV line. Cells that a spreadsheet would run as a formula are prefixed with `'`. */
export function csvLine(cells: (string | number | null | undefined)[]): string {
  return (
    cells
      .map((cell) => {
        if (cell === null || cell === undefined) return '';
        let text = String(cell);
        if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
      })
      .join(',') + '\r\n'
  );
}
