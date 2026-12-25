import { ApiPropertyOptional } from '@nestjs/swagger';
import { Limits } from '@storeapp/shared';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

/** `page` / `pageSize` query parameters for admin tables. */
export class PageQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: Limits.PAGE_SIZE_MAX,
    default: Limits.PAGE_SIZE_DEFAULT,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Limits.PAGE_SIZE_MAX)
  pageSize: number = Limits.PAGE_SIZE_DEFAULT;
}
