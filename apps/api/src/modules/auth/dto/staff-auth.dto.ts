import { ApiProperty } from '@nestjs/swagger';
import { ALL_PERMISSIONS, Limits, type Permission, Patterns } from '@storeapp/shared';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { StaffUserDto } from '../../staff/dto/staff.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Passwords: length rules only (NIST 800-63B); never trimmed. */
function NewPassword() {
  return (target: object, key: string) => {
    ApiProperty({
      minLength: Limits.PASSWORD_MIN,
      maxLength: Limits.PASSWORD_MAX,
      format: 'password',
    })(target, key);
    IsString()(target, key);
    MinLength(Limits.PASSWORD_MIN)(target, key);
    MaxLength(Limits.PASSWORD_MAX)(target, key);
  };
}

export class StaffLoginDto {
  @ApiProperty({ example: 'admin@storeapp.local', maxLength: Limits.EMAIL_MAX })
  @Transform(trim)
  @IsEmail()
  @MaxLength(Limits.EMAIL_MAX)
  email!: string;

  /** Not length-checked beyond the maximum: older passwords may predate the rules. */
  @ApiProperty({ format: 'password', maxLength: Limits.PASSWORD_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(Limits.PASSWORD_MAX)
  password!: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ maxLength: Limits.EMAIL_MAX })
  @Transform(trim)
  @IsEmail()
  @MaxLength(Limits.EMAIL_MAX)
  email!: string;
}

export class SetPasswordWithLinkDto {
  @ApiProperty({ description: 'The token from the emailed link', maxLength: Limits.LINK_TOKEN_MAX })
  @Matches(Patterns.LINK_TOKEN, { message: 'token is not valid' })
  token!: string;

  @NewPassword()
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty({ format: 'password', maxLength: Limits.PASSWORD_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(Limits.PASSWORD_MAX)
  currentPassword!: string;

  @NewPassword()
  newPassword!: string;
}

export class StaffSessionDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Refresh (POST /auth/staff/refresh) shortly before this',
  })
  accessExpiresAt!: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'The session ends here; sign in again after it',
  })
  sessionExpiresAt!: Date;
}

export class StaffProfileDto extends StaffUserDto {
  @ApiProperty({ enum: ALL_PERMISSIONS, isArray: true, description: 'Effective permissions' })
  permissions!: Permission[];
}

export class StaffLoginResultDto extends StaffSessionDto {
  @ApiProperty({ type: StaffProfileDto })
  user!: StaffProfileDto;
}
