import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  type ContrastWarning,
  Limits,
  type Locale,
  LOCALES,
  OPERATIONAL_SETTING_FIELDS,
  Patterns,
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
const MAX_MONEY = Number.MAX_SAFE_INTEGER;
const nullable = () => ValidateIf((_o, v) => v !== null);

/** `{ [key]: positive integer }`, e.g. SLA minutes per order status. */
function IsPositiveIntRecord(options?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isPositiveIntRecord',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'object' &&
          value !== null &&
          !Array.isArray(value) &&
          Object.values(value).every((v) => Number.isInteger(v) && (v as number) > 0),
        defaultMessage: () => '$property must map names to positive whole numbers',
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
          Object.keys(value).length <= 20 &&
          Object.entries(value).every(
            ([k, v]) => /^[a-z][a-z0-9_]{0,29}$/.test(k) && typeof v === 'string' && isHttpsUrl(v),
          ),
        defaultMessage: () => '$property must map network names to https URLs',
      },
    },
    options,
  );
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:' && value.length <= 500;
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
  @Min(1)
  @Max(10)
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
  @Max(24 * 30)
  codAutoCancelHours?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  returnWindowDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  lowStockDefault?: number;

  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'integer', minimum: 1 } })
  @IsOptional()
  @IsPositiveIntRecord()
  stageSlaMinutes?: Record<string, number>;
}

export class UpdateStoreSettingsDto extends VersionedPatch {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  brandNameEn?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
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

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @IsOptional()
  @nullable()
  @IsString()
  @MaxLength(500)
  addressEn?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @IsOptional()
  @nullable()
  @IsString()
  @MaxLength(500)
  addressUr?: string | null;

  @ApiPropertyOptional({ type: ThemeDto, description: 'Validated against the theme schema' })
  @IsOptional()
  @IsObject()
  theme?: Theme;

  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string', format: 'uri' } })
  @IsOptional()
  @IsUrlRecord()
  socialLinks?: Record<string, string>;

  @ApiPropertyOptional({ pattern: '^[A-Z0-9]{1,10}$', example: 'ORD' })
  @IsOptional()
  @Matches(/^[A-Z0-9]{1,10}$/)
  orderNumberPrefix?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(24 * 60)
  onlinePaymentWindowMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(24 * 60)
  checkoutReservationMinutes?: number;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'G-ABC123XYZ9' })
  @IsOptional()
  @nullable()
  @Matches(/^G-[A-Z0-9]{4,20}$/)
  ga4MeasurementId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '123456789012345' })
  @IsOptional()
  @nullable()
  @Matches(/^\d{5,20}$/)
  metaPixelId?: string | null;
}
