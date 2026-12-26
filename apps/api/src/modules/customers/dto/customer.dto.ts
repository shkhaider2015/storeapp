import { ApiProperty } from '@nestjs/swagger';
import { type Locale, Limits, LOCALES } from '@storeapp/shared';
import { IsIn } from 'class-validator';
import { MayBeOmitted, TextField } from '../../../core/http/fields';
import { type Customer } from '../entities/customer.entity';

export class CustomerProfileDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, nullable: true })
  fullName!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Confirmed address' })
  email!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Confirmed number, E.164' })
  phoneE164!: string | null;

  @ApiProperty({ description: 'Whether they can sign in with a password' })
  hasPassword!: boolean;

  @ApiProperty({ enum: LOCALES, description: 'Language of our messages to them' })
  preferredLocale!: Locale;
}

export class UpdateProfileDto {
  @TextField(Limits.PERSON_NAME_MAX, { optional: true })
  fullName?: string;

  @ApiProperty({ enum: LOCALES, required: false })
  @MayBeOmitted()
  @IsIn(LOCALES)
  preferredLocale?: Locale;
}

export function toCustomerProfile(customer: Customer): CustomerProfileDto {
  return {
    id: customer.id,
    fullName: customer.fullName,
    email: customer.emailVerifiedAt ? customer.email : null,
    phoneE164: customer.phoneVerifiedAt ? customer.phoneE164 : null,
    hasPassword: customer.passwordHash !== null,
    preferredLocale: customer.preferredLocale,
  };
}
