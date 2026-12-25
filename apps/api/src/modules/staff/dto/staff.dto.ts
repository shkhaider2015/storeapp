import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Limits, type Locale, LOCALES, Patterns, StaffUserStatus } from '@storeapp/shared';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PageQueryDto } from '../../../core/http/page-query.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class RoleRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'PICKER' })
  code!: string;

  @ApiProperty({ example: 'Picker' })
  name!: string;
}

export class StaffUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Ayesha Khan' })
  fullName!: string;

  @ApiProperty({ example: 'ayesha@example.pk' })
  email!: string;

  @ApiProperty({ type: String, nullable: true, example: '+923001234567' })
  phoneE164!: string | null;

  @ApiProperty({ enum: Object.values(StaffUserStatus) })
  status!: StaffUserStatus;

  @ApiProperty({ enum: LOCALES })
  preferredLocale!: Locale;

  @ApiProperty({ description: 'Must replace a temporary password before doing anything else' })
  passwordChangeRequired!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastLoginAt!: Date | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Set while sign-in is locked after repeated wrong passwords',
  })
  lockedUntil!: Date | null;

  @ApiProperty({ type: [RoleRefDto] })
  roles!: RoleRefDto[];

  @ApiProperty({ description: 'Send back on PATCH; a stale value gets 409 VERSION_CONFLICT' })
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class StaffListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Matches name or email', maxLength: Limits.SEARCH_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(Limits.SEARCH_MAX)
  search?: string;

  @ApiPropertyOptional({ enum: Object.values(StaffUserStatus) })
  @IsOptional()
  @IsIn(Object.values(StaffUserStatus))
  status?: StaffUserStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roleId?: string;
}

export class InviteStaffDto {
  @ApiProperty({ maxLength: Limits.PERSON_NAME_MAX })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(Limits.PERSON_NAME_MAX)
  fullName!: string;

  @ApiProperty({ maxLength: Limits.EMAIL_MAX })
  @Transform(trim)
  @IsEmail()
  @MaxLength(Limits.EMAIL_MAX)
  email!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '+923001234567' })
  @IsOptional()
  @Matches(Patterns.E164, { message: 'phoneE164 must be an E.164 number such as +923001234567' })
  phoneE164?: string | null;

  @ApiPropertyOptional({ enum: LOCALES, default: 'en', description: 'Language of their emails' })
  @IsOptional()
  @IsIn(LOCALES)
  preferredLocale?: Locale;

  @ApiProperty({ type: [String], format: 'uuid', minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(Limits.STAFF_ROLES_MAX)
  @IsUUID('all', { each: true })
  roleIds!: string[];
}

export class UpdateStaffDto {
  @ApiProperty({ description: 'The version you loaded' })
  @IsInt()
  @Min(1)
  version!: number;

  @ApiPropertyOptional({ maxLength: Limits.PERSON_NAME_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(Limits.PERSON_NAME_MAX)
  fullName?: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'null removes the number' })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @Matches(Patterns.E164, { message: 'phoneE164 must be an E.164 number such as +923001234567' })
  phoneE164?: string | null;

  @ApiPropertyOptional({ enum: LOCALES })
  @IsOptional()
  @IsIn(LOCALES)
  preferredLocale?: Locale;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description: 'Replaces all roles. Ends the user\u2019s sessions. Not allowed on yourself.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(Limits.STAFF_ROLES_MAX)
  @IsUUID('all', { each: true })
  roleIds?: string[];
}
