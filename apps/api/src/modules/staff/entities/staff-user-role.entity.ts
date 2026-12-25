import {
  CreateDateColumn,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { Role } from './role.entity';
import { StaffUser } from './staff-user.entity';

/** A role held by a staff user. Assignments and removals are audited. */
@Entity('staff_user_roles')
@Audited({ entityType: 'staff_user_role', exclude: ['assignedAt'] })
@Index('ix_staff_user_roles_role', ['roleId'])
@Index('ix_staff_user_roles_assigned_by', ['assignedBy'])
export class StaffUserRole {
  @PrimaryColumn({
    name: 'staff_user_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_staff_user_roles',
  })
  staffUserId!: string;

  @PrimaryColumn({ name: 'role_id', type: 'uuid', primaryKeyConstraintName: 'pk_staff_user_roles' })
  roleId!: string;

  @Column({ name: 'assigned_by', type: 'uuid', nullable: true })
  assignedBy!: string | null;

  @CreateDateColumn({ name: 'assigned_at', type: 'timestamptz' })
  assignedAt!: Date;

  @ManyToOne(() => StaffUser, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'staff_user_id', foreignKeyConstraintName: 'fk_staff_user_roles_staff_user' })
  staffUser?: StaffUser;

  /** RESTRICT: a role still held by someone cannot be deleted (ROLE_IN_USE). */
  @ManyToOne(() => Role, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'role_id', foreignKeyConstraintName: 'fk_staff_user_roles_role' })
  role?: Role;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assigned_by', foreignKeyConstraintName: 'fk_staff_user_roles_assigned_by' })
  assigner?: StaffUser | null;
}
