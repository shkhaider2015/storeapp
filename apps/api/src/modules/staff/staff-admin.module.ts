import { Module } from '@nestjs/common';
import {
  AdminPermissionsController,
  AdminRolesController,
} from './controllers/admin-roles.controller';
import { AdminStaffController } from './controllers/admin-staff.controller';
import { StaffModule } from './staff.module';

/** `/admin/staff`, `/admin/roles`, `/admin/permissions` (api process only). */
@Module({
  imports: [StaffModule],
  controllers: [AdminStaffController, AdminRolesController, AdminPermissionsController],
})
export class StaffAdminModule {}
