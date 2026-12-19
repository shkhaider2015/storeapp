import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ACCENT_CHOICES,
  type AccentChoice,
  PRIMARY_CHOICES,
  type PrimaryChoice,
  type ThemeTokens,
  themeTokensSchema,
} from '@storeapp/shared';

const tokensSchema = {
  type: 'object' as const,
  additionalProperties: false,
  required: Object.keys(themeTokensSchema.shape),
  properties: Object.fromEntries(
    Object.keys(themeTokensSchema.shape).map((key) => [
      key,
      { type: 'string' as const, pattern: '^#[0-9a-fA-F]{6}$', example: '#1A2B4C' },
    ]),
  ),
};

export class ThemeDto {
  @ApiProperty({ enum: PRIMARY_CHOICES })
  primaryChoice!: PrimaryChoice;

  @ApiProperty({ enum: ACCENT_CHOICES })
  accentChoice!: AccentChoice;

  @ApiProperty(tokensSchema)
  light!: ThemeTokens;

  @ApiProperty(tokensSchema)
  dark!: ThemeTokens;
}

export class LocalizedTextDto {
  @ApiProperty()
  en!: string;

  @ApiProperty()
  ur!: string;
}

export class OptionalLocalizedTextDto {
  @ApiProperty({ type: String, nullable: true })
  en!: string | null;

  @ApiProperty({ type: String, nullable: true })
  ur!: string | null;
}

export class StoreContactDto {
  @ApiProperty({ type: String, nullable: true })
  email!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '+923001234567' })
  phoneE164!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '+923001234567' })
  whatsappE164!: string | null;
}

export class StoreCheckoutRulesDto {
  @ApiProperty({ description: 'Paisa; for cities without a shipping zone', example: 25000 })
  defaultShippingFee!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Paisa; null = no free shipping' })
  freeShippingThreshold!: number | null;

  @ApiProperty()
  codEnabled!: boolean;

  @ApiProperty({ description: 'Paisa; 0 = none' })
  codFee!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Paisa; null = no limit' })
  codMaxOrderValue!: number | null;

  @ApiProperty({ example: 7 })
  returnWindowDays!: number;
}

export class StoreAnalyticsDto {
  @ApiProperty({ type: String, nullable: true, description: 'Empty = disabled' })
  ga4MeasurementId!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Empty = disabled' })
  metaPixelId!: string | null;
}

/** What the storefront needs to render: no staff-only operational values. */
export class PublicSettingsDto {
  @ApiProperty({ type: LocalizedTextDto })
  brandName!: LocalizedTextDto;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  logoImageId!: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  logoDarkImageId!: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  faviconImageId!: string | null;

  @ApiProperty({ example: 'PKR' })
  currencyCode!: string;

  @ApiProperty({ example: 2 })
  currencyMinorUnits!: number;

  @ApiProperty({ example: 'en' })
  defaultLocale!: string;

  @ApiProperty({ type: StoreContactDto })
  contact!: StoreContactDto;

  @ApiProperty({ type: OptionalLocalizedTextDto })
  address!: OptionalLocalizedTextDto;

  @ApiProperty({ type: ThemeDto })
  theme!: ThemeDto;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string', format: 'uri' },
    example: { instagram: 'https://instagram.com/brand' },
  })
  socialLinks!: Record<string, string>;

  @ApiProperty({ type: StoreCheckoutRulesDto })
  checkout!: StoreCheckoutRulesDto;

  @ApiProperty({ type: StoreAnalyticsDto })
  analytics!: StoreAnalyticsDto;

  @ApiProperty({ description: 'Changes whenever settings change (cache busting)' })
  version!: number;
}
