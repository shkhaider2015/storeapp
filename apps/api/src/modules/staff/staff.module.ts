import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PermissionRecord } from './entities/permission.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { StaffUserRole } from './entities/staff-user-role.entity';
import { StaffUser } from './entities/staff-user.entity';
import { RolesService } from './services/roles.service';
import { StaffCredentialsService } from './services/staff-credentials.service';
import { StaffService } from './services/staff.service';

/**
 * Staff users, roles and permissions (docs/04-permissions.md): entities and services,
 * shared by the api and the worker. The admin routes are in StaffAdminModule (api only).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([StaffUser, Role, PermissionRecord, RolePermission, StaffUserRole]),
  ],
  providers: [StaffService, StaffCredentialsService, RolesService],
  exports: [StaffService, StaffCredentialsService, RolesService],
})
export class StaffModule {}
