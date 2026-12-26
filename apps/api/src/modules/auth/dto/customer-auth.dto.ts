import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { type Locale, Limits, LOCALES, Patterns } from '@storeapp/shared';
import { Transform } from 'class-transformer';
import { IsIn, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import {
  CurrentPasswordField,
  EmailField,
  NewPasswordField,
  PkMobileField,
  TextField,
} from '../../../core/http/fields';
import { CustomerProfileDto } from '../../customers/dto/customer.dto';

class LocaleDto {
  @ApiProperty({ enum: LOCALES, description: 'Language of the message, and of a new account' })
  @IsIn(LOCALES)
  locale!: Locale;
}

export class CodeDto {
  @PkMobileField()
  phone!: string;

  @ApiProperty({ example: '123456' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @Matches(Patterns.OTP_CODE)
  code!: string;
}

export class RegisterByEmailDto extends LocaleDto {
  @TextField(Limits.PERSON_NAME_MAX)
  fullName!: string;

  @EmailField()
  email!: string;

  @NewPasswordField()
  password!: string;
}

export class VerifyEmailDto {
  @ApiProperty({ description: 'The token from the emailed link', maxLength: Limits.LINK_TOKEN_MAX })
  @Matches(Patterns.LINK_TOKEN, { message: 'token is not valid' })
  token!: string;

  @CurrentPasswordField({ optional: true })
  password?: string;
}

export class CustomerLoginDto {
  @ApiProperty({ description: 'Email address or mobile number', maxLength: Limits.EMAIL_MAX })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(Limits.EMAIL_MAX)
  identifier!: string;

  @CurrentPasswordField()
  password!: string;
}

export class RequestCodeDto extends LocaleDto {
  @PkMobileField()
  phone!: string;
}

export class VerifyCodeDto extends CodeDto {
  @ApiProperty({ enum: LOCALES, description: 'Language of a new account' })
  @IsIn(LOCALES)
  locale!: Locale;
}

export class ForgotCustomerPasswordDto extends LocaleDto {
  @ApiPropertyOptional({ format: 'email', description: 'Give either an email or a phone' })
  @ValidateIf((dto: ForgotCustomerPasswordDto) => dto.email !== undefined || !dto.phone)
  @EmailField()
  email?: string;

  @PkMobileField({ optional: true })
  phone?: string;
}

export class ResetWithLinkDto {
  @ApiProperty({ description: 'The token from the emailed link', maxLength: Limits.LINK_TOKEN_MAX })
  @Matches(Patterns.LINK_TOKEN, { message: 'token is not valid' })
  token!: string;

  @NewPasswordField()
  password!: string;
}

export class ResetWithCodeDto extends CodeDto {
  @NewPasswordField()
  password!: string;
}

export class ChangeEmailDto extends LocaleDto {
  @EmailField()
  email!: string;
}

export class ChangePhoneDto extends RequestCodeDto {}

export class ConfirmPhoneDto extends CodeDto {}

export class SetCustomerPasswordDto {
  @CurrentPasswordField({ optional: true })
  currentPassword?: string;

  @NewPasswordField()
  newPassword!: string;
}

export class CustomerSessionDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Refresh (POST /auth/customer/refresh) shortly before this',
  })
  accessExpiresAt!: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'The session ends here; sign in again after it',
  })
  sessionExpiresAt!: Date;
}

export class CustomerLoginResultDto extends CustomerSessionDto {
  @ApiProperty({ type: CustomerProfileDto })
  customer!: CustomerProfileDto;
}

export class CodeLoginResultDto extends CustomerLoginResultDto {
  @ApiProperty({ description: 'The account was created just now' })
  isNew!: boolean;
}

export class VerifyEmailResultDto {
  @ApiProperty({ type: CustomerProfileDto })
  customer!: CustomerProfileDto;

  @ApiProperty({
    type: CustomerSessionDto,
    nullable: true,
    description: 'Null when they were already signed in',
  })
  session!: CustomerSessionDto | null;
}
