import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PhoneRiskStatus, refusalPercent, RiskRules } from '@storeapp/shared';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { NullableTextField, PkMobileField } from '../../../core/http/fields';
import { PageQueryDto } from '../../../core/http/page-query.dto';
import { type PhoneRiskProfile } from '../entities/phone-risk-profile.entity';

export class PhoneRiskListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: PhoneRiskStatus, enumName: 'PhoneRiskStatus' })
  @IsOptional()
  @IsIn(Object.values(PhoneRiskStatus))
  status?: PhoneRiskStatus;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 100,
    description: 'At least this percentage of finished COD orders was refused or came back',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  minRefusalPercent?: number;
}

/** In a body, not in the address: phone numbers must not end up in access logs. */
export class SearchPhoneRiskDto {
  @PkMobileField()
  phone!: string;
}

export class SetPhoneRiskDto extends SearchPhoneRiskDto {
  @ApiProperty({ enum: PhoneRiskStatus, enumName: 'PhoneRiskStatus' })
  @IsIn(Object.values(PhoneRiskStatus))
  status!: PhoneRiskStatus;

  @NullableTextField(RiskRules.REASON_MAX, 'For staff. Required for FLAGGED and BLOCKED')
  reason: string | null = null;
}

export class PhoneRiskProfileDto {
  @ApiProperty({ example: '+923001234567' })
  phone!: string;

  @ApiProperty({ enum: PhoneRiskStatus, enumName: 'PhoneRiskStatus' })
  status!: PhoneRiskStatus;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Staff member who set the status' })
  statusSetBy!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  statusSetAt!: Date | null;

  @ApiProperty({ type: 'integer' })
  codOrders!: number;

  @ApiProperty({ type: 'integer' })
  delivered!: number;

  @ApiProperty({ type: 'integer' })
  refused!: number;

  @ApiProperty({ type: 'integer' })
  returnedRto!: number;

  @ApiProperty({ type: 'integer' })
  cancelled!: number;

  @ApiProperty({ type: 'integer', description: 'Confirmation calls nobody answered' })
  unreachable!: number;

  @ApiProperty({ type: 'integer', description: 'Of the finished COD orders' })
  refusalPercent!: number;
}

export function toPhoneRiskProfileDto(profile: PhoneRiskProfile): PhoneRiskProfileDto {
  const { codOrders, delivered, refused, returnedRto, cancelled, unreachable } = profile;
  return {
    phone: profile.phoneE164,
    status: profile.status,
    reason: profile.statusReason,
    statusSetBy: profile.setter?.fullName ?? null,
    statusSetAt: profile.statusSetAt,
    codOrders,
    delivered,
    refused,
    returnedRto,
    cancelled,
    unreachable,
    refusalPercent: refusalPercent(profile),
  };
}
