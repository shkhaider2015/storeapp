import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  type ContrastWarning,
  Limits,
  type Locale,
  LOCALES,
  OPERATIONAL_SETTING_FIELDS,
  isSlaOrderStatus,
  Patterns,
  SettingsLimits,
  SLA_ORDER_STATUSES,
  type Theme,
} from '@storeapp/shared';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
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
  type ValidationOptions,
} from 'class-validator';
import { ThemeDto } from './settings.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MAX_MONEY = SettingsLimits.MONEY_MAX;
const L = SettingsLimits;
const nullable = () => ValidateIf((_o, v) => v !== null);

/** `{ [order status]: minutes }` for the statuses in SLA_ORDER_STATUSES. */
function IsStageSlaMinutes(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isStageSlaMinutes',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'object' &&
          value !== null &&
          !Array.isArray(value) &&
          Object.entries(value).every(
            ([k, v]) => isSlaOrderStatus(k) && Number.isInteger(v) && (v as number) > 0,
          ),
        defaultMessage: () => '$property must map SLA order statuses to positive whole numbers',
      },
    },
    options,
  );
}

/** `{ [network]: https URL }` for social links. */
function IsUrlRecord(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isUrlRecord',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'object' &&
          value !== null &&
          !Array.isArray(value) &&
          Object.keys(value).length <= L.SOCIAL_LINKS_MAX &&
          Object.entries(value).every(
            ([k, v]) => Patterns.SOCIAL_NETWORK.test(k) && typeof v === 'string' && isHttpsUrl(v),
          ),
        defaultMessage: () => '$property must map network names to https URLs',
      },
    },
    options,
  );
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:' && value.length <= L.URL_MAX;
  } catch {
    return false;
  }
}

// ---------- responses ----------

/** Settings as staff see them: only the fields their permissions allow. */
export class AdminSettingsDto {
  @ApiProperty({ description: 'Send back on PATCH; a stale value gets 409 VERSION_CONFLICT' })
  version!: number;

  @ApiProperty({
    enum: OPERATIONAL_SETTING_FIELDS,
    isArray: true,
    description: 'Operational fields this user may edit (and sees below)',
  })
  operationalFields!: string[];

  @ApiProperty({ description: 'True when the user holds settings.store and sees the store fields' })
  canEditStore!: boolean;

  // Operational (paisa for money)
  @ApiPropertyOptional() defaultShippingFee?: number;
  @ApiPropertyOptional({ type: Number, nullable: true }) freeShippingThreshold?: number | null;
  @ApiPropertyOptional() maxDeliveryAttempts?: number;
  @ApiPropertyOptional() codEnabled?: boolean;
  @ApiPropertyOptional() codFee?: number;
  @ApiPropertyOptional({ type: Number, nullable: true }) codMaxOrderValue?: number | null;
  @ApiPropertyOptional() codAutoCancelHours?: number;
  @ApiPropertyOptional({ type: Number, nullable: true }) codReviewOrderValue?: number | null;
  @ApiPropertyOptional() returnWindowDays?: number;
  @ApiPropertyOptional() lowStockDefault?: number;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'integer' } })
  stageSlaMinutes?: Record<string, number>;

  // Store (settings.store)
  @ApiPropertyOptional() brandNameEn?: string;
  @ApiPropertyOptional() brandNameUr?: string;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true }) logoImageId?:
    string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  logoDarkImageId?: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  faviconImageId?: string | null;
  @ApiPropertyOptional({ example: 'PKR' }) currencyCode?: string;
  @ApiPropertyOptional({ example: 2 }) currencyMinorUnits?: number;
  @ApiPropertyOptional({ enum: LOCALES }) defaultLocale?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) contactEmail?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) contactPhoneE164?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) whatsappE164?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) addressEn?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) addressUr?: string | null;
  @ApiPropertyOptional({ type: ThemeDto }) theme?: Theme;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string', format: 'uri' } })
  socialLinks?: Record<string, string>;
  @ApiPropertyOptional() orderNumberPrefix?: string;
  @ApiPropertyOptional() onlinePaymentWindowMinutes?: number;
  @ApiPropertyOptional() checkoutReservationMinutes?: number;
  @ApiPropertyOptional({ type: String, nullable: true }) ga4MeasurementId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) metaPixelId?: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class ContrastWarningDto {
  @ApiProperty({ enum: ['light', 'dark'] }) mode!: string;
  @ApiProperty({ example: 'onPrimary' }) foreground!: string;
  @ApiProperty({ example: 'primary' }) background!: string;
  @ApiProperty({ example: 3.2 }) ratio!: number;
  @ApiProperty({ example: 4.5 }) required!: number;
}

export class SettingsUpdateResultDto {
  @ApiProperty({ type: AdminSettingsDto })
  settings!: AdminSettingsDto;

  @ApiProperty({
    type: [ContrastWarningDto],
    description: 'WCAG AA contrast failures in the theme. Saving is not blocked.',
  })
  themeWarnings!: ContrastWarning[];
}

// ---------- requests ----------

class VersionedPatch {
  @ApiProperty({ description: 'The version you loaded' })
  @IsInt()
  @Min(1)
  version!: number;
}

export class UpdateOperationalSettingsDto extends VersionedPatch {
  @ApiPropertyOptional({ description: 'Paisa' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_MONEY)
  defaultShippingFee?: number;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Paisa; null = none' })
  @IsOptional()
  @nullable()
  @IsInt()
  @Min(0)
  @Max(MAX_MONEY)
  freeShippingThreshold?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(L.MAX_DELIVERY_ATTEMPTS_MIN)
  @Max(L.MAX_DELIVERY_ATTEMPTS_MAX)
  maxDeliveryAttempts?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  codEnabled?: boolean;

  @ApiPropertyOptional({ description: 'Paisa' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_MONEY)
  codFee?: number;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Paisa; null = no limit' })
  @IsOptional()
  @nullable()
  @IsInt()
  @Min(1)
  @Max(MAX_MONEY)
  codMaxOrderValue?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(L.COD_AUTO_CANCEL_HOURS_MAX)
  codAutoCancelHours?: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Paisa: the first COD order of a phone above this looks risky; null = off',
  })
  @IsOptional()
  @nullable()
  @IsInt()
  @Min(1)
  @Max(MAX_MONEY)
  codReviewOrderValue?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(L.RETURN_WINDOW_DAYS_MAX)
  returnWindowDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(L.LOW_STOCK_MAX)
  lowStockDefault?: number;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'integer', minimum: 1 },
    description: `Minutes per order status; keys: ${SLA_ORDER_STATUSES.join(', ')}`,
  })
  @IsOptional()
  @IsStageSlaMinutes()
  stageSlaMinutes?: Record<string, number>;
}

export class UpdateStoreSettingsDto extends VersionedPatch {
  @ApiPropertyOptional({ maxLength: L.BRAND_NAME_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(L.BRAND_NAME_MAX)
  brandNameEn?: string;

  @ApiPropertyOptional({ maxLength: L.BRAND_NAME_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(L.BRAND_NAME_MAX)
  brandNameUr?: string;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @nullable()
  @IsUUID()
  logoImageId?: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @nullable()
  @IsUUID()
  logoDarkImageId?: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @nullable()
  @IsUUID()
  faviconImageId?: string | null;

  @ApiPropertyOptional({ enum: LOCALES })
  @IsOptional()
  @IsIn(LOCALES)
  defaultLocale?: Locale;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @nullable()
  @IsEmail()
  @MaxLength(Limits.EMAIL_MAX)
  contactEmail?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @nullable()
  @Matches(Patterns.E164)
  contactPhoneE164?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @nullable()
  @Matches(Patterns.E164)
  whatsappE164?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: L.ADDRESS_MAX })
  @IsOptional()
  @nullable()
  @IsString()
  @MaxLength(L.ADDRESS_MAX)
  addressEn?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: L.ADDRESS_MAX })
  @IsOptional()
  @nullable()
  @IsString()
  @MaxLength(L.ADDRESS_MAX)
  addressUr?: string | null;

  @ApiPropertyOptional({ type: ThemeDto, description: 'Validated against the theme schema' })
  @IsOptional()
  @IsObject()
  theme?: Theme;

  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string', format: 'uri' } })
  @IsOptional()
  @IsUrlRecord()
  socialLinks?: Record<string, string>;

  @ApiPropertyOptional({ pattern: Patterns.ORDER_NUMBER_PREFIX.source, example: 'ORD' })
  @IsOptional()
  @Matches(Patterns.ORDER_NUMBER_PREFIX)
  orderNumberPrefix?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(L.TIMER_MINUTES_MIN)
  @Max(L.TIMER_MINUTES_MAX)
  onlinePaymentWindowMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(L.TIMER_MINUTES_MIN)
  @Max(L.TIMER_MINUTES_MAX)
  checkoutReservationMinutes?: number;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'G-ABC123XYZ9' })
  @IsOptional()
  @nullable()
  @Matches(Patterns.GA4_MEASUREMENT_ID)
  ga4MeasurementId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '123456789012345' })
  @IsOptional()
  @nullable()
  @Matches(Patterns.META_PIXEL_ID)
  metaPixelId?: string | null;
}
