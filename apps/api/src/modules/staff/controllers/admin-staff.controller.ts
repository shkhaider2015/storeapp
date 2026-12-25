import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@storeapp/shared';
import { Audit } from '../../../core/audit/audit.decorator';
import { CurrentStaff, RequirePermissions } from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { type Paginated } from '../../../core/http/paginated';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../../core/swagger/api-responses.decorator';
import { InviteStaffDto, StaffListQueryDto, StaffUserDto, UpdateStaffDto } from '../dto/staff.dto';
import { StaffService } from '../services/staff.service';

/** Staff accounts (SUPER_ADMIN only, docs/05-api.md). */
@ApiTags('admin: staff')
@Controller('admin/staff')
@RequirePermissions(Permission.STAFF_MANAGE)
export class AdminStaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @ApiOperation({ summary: 'List staff users' })
  @ApiPaginatedResponse(StaffUserDto)
  @ApiErrorResponses(400, 401, 403)
  list(@Query() query: StaffListQueryDto): Promise<Paginated<StaffUserDto>> {
    return this.staff.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One staff user' })
  @ApiEnvelopeResponse(StaffUserDto)
  @ApiErrorResponses(400, 401, 403, 404)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<StaffUserDto> {
    return this.staff.get(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Invite a staff user',
    description: 'Creates the account as INVITED and emails a link to set a password.',
  })
  @ApiEnvelopeResponse(StaffUserDto, 201)
  @ApiErrorResponses(400, 401, 403, 409)
  invite(
    @Body() body: InviteStaffDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<StaffUserDto> {
    return this.staff.invite(body, actor.id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit profile and roles',
    description:
      'Changing roles ends the user\u2019s sessions and takes effect on their next request. ' +
      'You cannot change your own roles; the last active super admin keeps the role.',
  })
  @ApiEnvelopeResponse(StaffUserDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateStaffDto,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<StaffUserDto> {
    return this.staff.update(id, body, actor.id);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Deactivate a staff user',
    description:
      'Ends every session immediately. Not allowed on yourself or the last active super admin.',
  })
  @ApiEnvelopeResponse(StaffUserDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<StaffUserDto> {
    return this.staff.deactivate(id, actor.id);
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reactivate a staff user',
    description: 'Someone who never accepted their invite goes back to INVITED.',
  })
  @ApiEnvelopeResponse(StaffUserDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  reactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() actor: AuthenticatedStaff,
  ): Promise<StaffUserDto> {
    return this.staff.reactivate(id, actor.id);
  }

  @Post(':id/reset-password')
  @HttpCode(202)
  @Audit('staff_user.access_link_sent', { entityType: 'staff_user', entityIdParam: 'id' })
  @ApiOperation({
    summary: 'Email a password reset link',
    description: 'Sends a new invite instead if the user has not accepted theirs yet.',
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async resetPassword(@Param('id', ParseUUIDPipe) id: string): Promise<null> {
    await this.staff.sendAccessLink(id);
    return null;
  }
}
