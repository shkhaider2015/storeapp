import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Limits } from '@storeapp/shared';
import { toPkMobile } from '@storeapp/shared/phone';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateBy,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/** May be left out, but not null (`@IsOptional()` lets null through to the column). */
export const MayBeOmitted = () => ValidateIf((_object, value) => value !== undefined);

/** Required text (`optional`: may be left out of a PATCH), trimmed. */
export function TextField(max: number, options: { optional?: boolean } = {}) {
  const required = !options.optional;
  return applyDecorators(
    ApiProperty({ type: String, maxLength: max, required }),
    ...(required ? [] : [MayBeOmitted()]),
    Transform(trim),
    IsString(),
    MinLength(1),
    MaxLength(max),
  );
}

/** Optional text; blank becomes null. */
export function NullableTextField(max: number, description?: string) {
  return applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true, maxLength: max, description }),
    IsOptional(),
    Transform(trimToNull),
    IsString(),
    MaxLength(max),
  );
}

/** The optimistic-lock version, in a body or a query string. */
export function VersionField() {
  return applyDecorators(
    ApiProperty({ type: Number, description: 'The version you loaded' }),
    Type(() => Number),
    IsInt(),
    Min(1),
  );
}

/**
 * A whole number: money in paisa, a limit, a quantity. `nullable`: null means none;
 * `optional`: may be left out.
 */
export function IntField(options: {
  min: number;
  max: number;
  optional?: boolean;
  nullable?: boolean;
  description?: string;
}) {
  const { min, max, optional = false, nullable = false, description } = options;
  return applyDecorators(
    ApiProperty({
      type: 'integer',
      minimum: min,
      maximum: max,
      required: !optional,
      nullable,
      description,
    }),
    ValidateIf(
      (_object, value) => !(optional && value === undefined) && !(nullable && value === null),
    ),
    IsInt(),
    Min(min),
    Max(max),
  );
}

/** Distinct ids, at most `max`. May be left out. */
export function IdListField(max: number, description?: string) {
  return applyDecorators(
    ApiPropertyOptional({ type: [String], format: 'uuid', maxItems: max, description }),
    MayBeOmitted(),
    IsArray(),
    ArrayMaxSize(max),
    ArrayUnique(),
    IsUUID(undefined, { each: true }),
  );
}

/** A moment with its UTC offset, or null. May be left out. */
export function NullableInstantField(description?: string) {
  return applyDecorators(
    ApiPropertyOptional({ type: String, format: 'date-time', nullable: true, description }),
    IsOptional(),
    IsISO8601({ strict: true }),
    Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/, {
      message: '$property must have a time and a UTC offset',
    }),
  );
}

/** Required, but may be null: leaving it out by mistake must not mean the top level. */
export function ParentField() {
  return applyDecorators(
    ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Null = top level' }),
    ValidateIf((_object, value) => value !== null),
    IsUUID(),
  );
}

export class VersionDto {
  @VersionField()
  version!: number;
}

export class OrderedIdsDto {
  @ApiProperty({ type: [String], format: 'uuid', description: 'Every id, in the new order' })
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ids!: string[];
}

const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** An email address, trimmed and in lower case. */
export function EmailField() {
  return applyDecorators(
    ApiProperty({ format: 'email', maxLength: Limits.EMAIL_MAX }),
    Transform(lowerTrim),
    IsEmail(),
    MaxLength(Limits.EMAIL_MAX),
  );
}

/** An email address that may be left out; blank becomes null. */
export function NullableEmailField(description?: string) {
  return applyDecorators(
    ApiPropertyOptional({
      type: String,
      format: 'email',
      nullable: true,
      maxLength: Limits.EMAIL_MAX,
      description,
    }),
    IsOptional(),
    Transform((params: { value: unknown }) => lowerTrim(params) || null),
    IsEmail(),
    MaxLength(Limits.EMAIL_MAX),
  );
}

/** A Pakistani mobile number as people type it; the handler gets it in E.164. */
export function PkMobileField(options: { optional?: boolean } = {}) {
  return applyDecorators(
    ApiProperty({ example: '0300 1234567', required: !options.optional }),
    ...(options.optional ? [MayBeOmitted()] : []),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? (toPkMobile(value) ?? value) : value,
    ),
    ValidateBy({
      name: 'isPkMobile',
      validator: {
        validate: (value: unknown) => typeof value === 'string' && toPkMobile(value) === value,
        defaultMessage: () => 'must be a Pakistani mobile number',
      },
    }),
  );
}

/** New passwords: length rules only (NIST 800-63B); never trimmed. */
export function NewPasswordField() {
  return applyDecorators(
    ApiProperty({
      minLength: Limits.PASSWORD_MIN,
      maxLength: Limits.PASSWORD_MAX,
      format: 'password',
    }),
    IsString(),
    MinLength(Limits.PASSWORD_MIN),
    MaxLength(Limits.PASSWORD_MAX),
  );
}

/** A password to check: older ones may predate the length rules. */
export function CurrentPasswordField(options: { optional?: boolean } = {}) {
  return applyDecorators(
    ApiProperty({
      format: 'password',
      maxLength: Limits.PASSWORD_MAX,
      required: !options.optional,
    }),
    ...(options.optional ? [MayBeOmitted()] : []),
    IsString(),
    MinLength(1),
    MaxLength(Limits.PASSWORD_MAX),
  );
}
