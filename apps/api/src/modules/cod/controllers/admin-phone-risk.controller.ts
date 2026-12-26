import { Body, Controller, Get, HttpCode, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission, PhoneRiskStatus } from '@storeapp/shared';
import { CurrentStaff, RequirePermissions } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import { Paginated } from '../../../core/http/paginated';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../core/swagger/api-responses.decorator';
import {
  PhoneRiskListQueryDto,
  PhoneRiskProfileDto,
  SearchPhoneRiskDto,
  SetPhoneRiskDto,
  toPhoneRiskProfileDto,
} from '../dto/phone-risk.dto';
import { PhoneRiskService } from '../services/phone-risk.service';

/** Phone numbers and cash on delivery (`risk.manage`). */
@ApiTags('admin: risk')
@Controller('admin/risk/phones')
@RequirePermissions(Permission.RISK_MANAGE)
export class AdminPhoneRiskController {
  constructor(private readonly risk: PhoneRiskService) {}

  @Get()
  @ApiOperation({ summary: 'Phone numbers with their COD history, the latest change first' })
  @ApiPaginatedResponse(PhoneRiskProfileDto)
  @ApiErrorResponses(400, 401, 403)
  async list(@Query() query: PhoneRiskListQueryDto): Promise<Paginated<PhoneRiskProfileDto>> {
    const { items, meta } = await this.risk.list(query);
    return new Paginated(items.map(toPhoneRiskProfileDto), meta);
  }

  @Post('search')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Look up one number',
    description: 'Empty when it never ordered cash on delivery and has no status.',
  })
  @ApiEnvelopeArrayResponse(PhoneRiskProfileDto)
  @ApiErrorResponses(400, 401, 403)
  async search(@Body() { phone }: SearchPhoneRiskDto): Promise<PhoneRiskProfileDto[]> {
    const { items } = await this.risk.list({ page: 1, pageSize: 1, phoneE164: phone });
    return items.map(toPhoneRiskProfileDto);
  }

  @Put()
  @ApiOperation({
    summary: 'Flag, block or clear a number',
    description:
      'BLOCKED: no cash on delivery, paying online still works. FLAGGED: orders need a manual ' +
      'review. Applies to orders from now on.',
  })
  @ApiEnvelopeResponse(PhoneRiskProfileDto)
  @ApiErrorResponses(400, 401, 403)
  async set(
    @Body() { phone, status, reason }: SetPhoneRiskDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<PhoneRiskProfileDto> {
    if (status !== PhoneRiskStatus.NORMAL && !reason) {
      throw DomainError.invalidField('reason', 'isNotEmpty', 'Say why');
    }
    return toPhoneRiskProfileDto(await this.risk.setStatus(phone, status, reason, staff.id));
  }
}
