import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { PermissionRecord } from './permission.entity';
import { Role } from './role.entity';

/** A permission granted to a role. Grants and revocations are audited. */
@Entity('role_permissions')
@Audited({ entityType: 'role_permission' })
@Index('ix_role_permissions_permission', ['permissionCode'])
export class RolePermission {
  @PrimaryColumn({ name: 'role_id', type: 'uuid', primaryKeyConstraintName: 'pk_role_permissions' })
  roleId!: string;

  @PrimaryColumn({
    name: 'permission_code',
    type: 'text',
    primaryKeyConstraintName: 'pk_role_permissions',
  })
  permissionCode!: string;

  @ManyToOne(() => Role, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'role_id', foreignKeyConstraintName: 'fk_role_permissions_role' })
  role?: Role;

  @ManyToOne(() => PermissionRecord, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'permission_code',
    foreignKeyConstraintName: 'fk_role_permissions_permission',
  })
  permission?: PermissionRecord;
}
