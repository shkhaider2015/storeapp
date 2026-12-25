import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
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
