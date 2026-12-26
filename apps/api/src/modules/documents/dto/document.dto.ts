import { ApiPropertyOptional } from '@nestjs/swagger';
import { DEFAULT_LOCALE, type Locale, LOCALES } from '@storeapp/shared';
import { IsIn } from 'class-validator';

export class DocumentQueryDto {
  @ApiPropertyOptional({ enum: LOCALES, default: DEFAULT_LOCALE })
  @IsIn(LOCALES)
  lang: Locale = DEFAULT_LOCALE;
}
