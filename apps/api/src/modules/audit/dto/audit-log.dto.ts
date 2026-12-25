import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AuditActorType, Limits } from '@storeapp/shared';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class AuditLogFiltersDto {
  @ApiPropertyOptional({ enum: Object.values(AuditActorType) })
  @IsOptional()
  @IsIn(Object.values(AuditActorType))
  actorType?: AuditActorType;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ example: 'store_settings' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityId?: string;

  @ApiPropertyOptional({ example: 'auth.login_failed', description: 'Exact action name' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  action?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description: 'From this instant (inclusive). The web converts Karachi dates to instants.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Before this instant' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class AuditLogListQueryDto extends AuditLogFiltersDto {
  @ApiPropertyOptional({ description: 'meta.nextCursor of the previous page' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: Limits.AUDIT_PAGE_SIZE_MAX,
    default: Limits.AUDIT_PAGE_SIZE_DEFAULT,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Limits.AUDIT_PAGE_SIZE_MAX)
  limit: number = Limits.AUDIT_PAGE_SIZE_DEFAULT;
}

export class AuditLogIdParamDto {
  @ApiProperty({ example: '1042' })
  @Matches(/^\d{1,19}$/, { message: 'id must be a number' })
  id!: string;
}

export class AuditLogSummaryDto {
  @ApiProperty({ example: '1042' })
  id!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ enum: Object.values(AuditActorType) })
  actorType!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  actorId!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Staff name for staff actors' })
  actorName!: string | null;

  @ApiProperty({ type: [String], example: ['ADMIN'] })
  actorRoles!: string[];

  @ApiProperty({ example: 'store_settings.update' })
  action!: string;

  @ApiProperty({ type: String, nullable: true })
  entityType!: string | null;

  @ApiProperty({ type: String, nullable: true })
  entityId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  ip!: string | null;

  @ApiProperty({ type: String, nullable: true })
  requestId!: string | null;
}

export class AuditLogDetailDto extends AuditLogSummaryDto {
  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description: 'Redacted',
  })
  before!: Record<string, unknown> | null;

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description: 'Redacted',
  })
  after!: Record<string, unknown> | null;

  @ApiProperty({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description: '`{ field: { before, after } }` for changed fields; secrets shown as [REDACTED]',
  })
  diff!: Record<string, unknown> | null;

  @ApiProperty({ type: 'object', additionalProperties: true })
  metadata!: Record<string, unknown>;

  @ApiProperty({ type: String, nullable: true })
  userAgent!: string | null;
}
