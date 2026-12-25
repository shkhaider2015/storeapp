import {
  Body,
  Controller,
  Delete,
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
import { RequireAnyPermission, RequirePermissions } from '../../../core/auth/auth.decorators';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import {
  CreateRoleDto,
  DeleteRoleQueryDto,
  PermissionDto,
  RoleDto,
  UpdateRoleDto,
} from '../dto/role.dto';
import { RolesService } from '../services/roles.service';

/** Roles and their permissions (SUPER_ADMIN only). */
@ApiTags('admin: roles')
@Controller('admin/roles')
@RequirePermissions(Permission.ROLES_MANAGE)
export class AdminRolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @ApiOperation({ summary: 'List roles with their permissions' })
  @ApiEnvelopeArrayResponse(RoleDto)
  @ApiErrorResponses(401, 403)
  list(): Promise<RoleDto[]> {
    return this.roles.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'One role' })
  @ApiEnvelopeResponse(RoleDto)
  @ApiErrorResponses(400, 401, 403, 404)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<RoleDto> {
    return this.roles.get(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a custom role' })
  @ApiEnvelopeResponse(RoleDto, 201)
  @ApiErrorResponses(400, 401, 403, 409)
  create(@Body() body: CreateRoleDto): Promise<RoleDto> {
    return this.roles.create(body);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit a role',
    description:
      'SUPER_ADMIN cannot be edited. Permission changes apply to holders on their next request.',
  })
  @ApiEnvelopeResponse(RoleDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateRoleDto): Promise<RoleDto> {
    return this.roles.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete a custom role',
    description: 'System roles and roles still held by someone cannot be deleted.',
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DeleteRoleQueryDto,
  ): Promise<void> {
    await this.roles.remove(id, query.version);
  }
}

/** The permission catalogue, for the roles screen. */
@ApiTags('admin: roles')
@Controller('admin/permissions')
@RequireAnyPermission(Permission.ROLES_MANAGE, Permission.STAFF_MANAGE)
export class AdminPermissionsController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @ApiOperation({ summary: 'Every permission code, grouped, with SUPER_ADMIN-only flags' })
  @ApiEnvelopeArrayResponse(PermissionDto)
  @ApiErrorResponses(401, 403)
  list(): readonly PermissionDto[] {
    return this.roles.permissionCatalogue();
  }
}
