import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@storeapp/shared';
import {
  CurrentStaff,
  RequireAnyPermission,
  RequirePermissions,
} from '../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../core/auth/authenticated-staff';
import { ApiEnvelopeResponse, ApiErrorResponses } from '../../core/swagger/api-responses.decorator';
import {
  AdminSettingsDto,
  SettingsUpdateResultDto,
  UpdateOperationalSettingsDto,
  UpdateStoreSettingsDto,
} from './admin-settings.dto';
import { toAdminSettings } from './admin-settings.mapper';
import { SettingsService } from './settings.service';

/** Store settings for staff: operational (ADMIN) and store (SUPER_ADMIN) fields. */
@ApiTags('admin: settings')
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @RequireAnyPermission(Permission.SHIPPING_MANAGE, Permission.COD_RULES, Permission.SETTINGS_STORE)
  @ApiOperation({ summary: 'Settings, limited to the fields your permissions allow' })
  @ApiEnvelopeResponse(AdminSettingsDto)
  @ApiErrorResponses(401, 403)
  async get(@CurrentStaff() staff: AuthenticatedStaff): Promise<AdminSettingsDto> {
    return toAdminSettings(await this.settings.get(), staff.permissions);
  }

  @Patch('operational')
  @RequireAnyPermission(Permission.SHIPPING_MANAGE, Permission.COD_RULES)
  @ApiOperation({
    summary: 'Update shipping, COD and other operational settings',
    description:
      'Shipping fields need shipping.manage, COD fields cod.rules, the rest either one. ' +
      'Sending a field you may not edit is refused with 403.',
  })
  @ApiEnvelopeResponse(SettingsUpdateResultDto)
  @ApiErrorResponses(400, 401, 403, 409)
  async updateOperational(
    @Body() { version, ...patch }: UpdateOperationalSettingsDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<SettingsUpdateResultDto> {
    const result = await this.settings.updateOperational(patch, version, staff.permissions);
    return {
      settings: toAdminSettings(result.settings, staff.permissions),
      themeWarnings: result.themeWarnings,
    };
  }

  @Patch('store')
  @RequirePermissions(Permission.SETTINGS_STORE)
  @ApiOperation({
    summary: 'Update brand, theme, contact, order numbers, timers and analytics IDs',
  })
  @ApiEnvelopeResponse(SettingsUpdateResultDto)
  @ApiErrorResponses(400, 401, 403, 409)
  async updateStore(
    @Body() { version, ...patch }: UpdateStoreSettingsDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<SettingsUpdateResultDto> {
    const result = await this.settings.updateStore(patch, version);
    return {
      settings: toAdminSettings(result.settings, staff.permissions),
      themeWarnings: result.themeWarnings,
    };
  }
}
