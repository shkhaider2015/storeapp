import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ALL_PERMISSIONS,
  Limits,
  type Permission,
  PermissionGroup,
  Patterns,
} from '@storeapp/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PermissionDto {
  @ApiProperty({ enum: ALL_PERMISSIONS, example: 'orders.confirm' })
  code!: Permission;

  @ApiProperty({ enum: Object.values(PermissionGroup) })
  group!: PermissionGroup;

  @ApiProperty({ description: 'English description; the web translates by code' })
  description!: string;

  @ApiProperty({ description: 'Held only by SUPER_ADMIN; can never be granted to a role' })
  superAdminOnly!: boolean;
}

export class RoleDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'WAREHOUSE_LEAD' })
  code!: string;

  @ApiProperty({ example: 'Warehouse lead' })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ description: 'Seeded role (SUPER_ADMIN, ADMIN, PICKER, VERIFIER, PACKER)' })
  isSystem!: boolean;

  @ApiProperty({ description: 'False only for SUPER_ADMIN' })
  editable!: boolean;

  @ApiProperty({ description: 'False for system roles' })
  deletable!: boolean;

  @ApiProperty({ enum: ALL_PERMISSIONS, isArray: true })
  permissions!: Permission[];

  @ApiProperty({ description: 'Staff users holding the role' })
  staffCount!: number;

  @ApiProperty()
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class CreateRoleDto {
  @ApiProperty({ example: 'WAREHOUSE_LEAD', pattern: Patterns.ROLE_CODE.source })
  @Matches(Patterns.ROLE_CODE, { message: 'code must be UPPER_SNAKE_CASE, 2-40 characters' })
  code!: string;

  @ApiProperty({ maxLength: Limits.ROLE_NAME_MAX })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(Limits.ROLE_NAME_MAX)
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: Limits.ROLE_DESCRIPTION_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(Limits.ROLE_DESCRIPTION_MAX)
  description?: string | null;

  @ApiProperty({
    enum: ALL_PERMISSIONS,
    isArray: true,
    description: 'SUPER_ADMIN-only codes are refused',
  })
  @IsArray()
  @ArrayMaxSize(ALL_PERMISSIONS.length)
  @IsString({ each: true })
  permissions!: string[];
}

export class UpdateRoleDto {
  @ApiProperty({ description: 'The version you loaded' })
  @IsInt()
  @Min(1)
  version!: number;

  @ApiPropertyOptional({ maxLength: Limits.ROLE_NAME_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(Limits.ROLE_NAME_MAX)
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: Limits.ROLE_DESCRIPTION_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(Limits.ROLE_DESCRIPTION_MAX)
  description?: string | null;

  @ApiPropertyOptional({
    enum: ALL_PERMISSIONS,
    isArray: true,
    description: 'Replaces all permissions; holders must refresh their session',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALL_PERMISSIONS.length)
  @IsString({ each: true })
  permissions?: string[];
}

export class DeleteRoleQueryDto {
  @ApiProperty({ description: 'The version you loaded' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;
}
