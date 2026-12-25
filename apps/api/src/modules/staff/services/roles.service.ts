import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ALL_PERMISSIONS,
  ErrorCode,
  isGrantablePermission,
  isPermission,
  type Permission,
  PERMISSION_DEFINITIONS,
  type PermissionDefinition,
  SystemRole,
} from '@storeapp/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { StaffAccessService } from '../../../core/auth/staff-access.service';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { RolePermission } from '../entities/role-permission.entity';
import { Role } from '../entities/role.entity';

export interface RoleView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  /** SUPER_ADMIN: cannot be edited or deleted. */
  editable: boolean;
  deletable: boolean;
  /** Every permission for SUPER_ADMIN, including ones added later. */
  permissions: Permission[];
  staffCount: number;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateRoleInput {
  code: string;
  name: string;
  description?: string | null;
  permissions: string[];
}

export interface UpdateRoleInput {
  version: number;
  name?: string;
  description?: string | null;
  permissions?: string[];
}

/**
 * Roles and their permissions (`roles.manage`, docs/04-permissions.md). SUPER_ADMIN
 * cannot be edited or deleted; system roles cannot be deleted; SUPER_ADMIN-only
 * permissions cannot be granted to any role (CLAUDE.md rule 12). Changing a role's
 * permissions bumps perms_version for everyone holding it.
 */
@Injectable()
export class RolesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly access: StaffAccessService,
  ) {}

  permissionCatalogue(): readonly PermissionDefinition[] {
    return PERMISSION_DEFINITIONS;
  }

  async list(): Promise<RoleView[]> {
    const roles = await this.dataSource.manager.find(Role, {
      order: { isSystem: 'DESC', name: 'ASC' },
    });
    return this.views(this.dataSource.manager, roles);
  }

  async get(id: string): Promise<RoleView> {
    return this.view(this.dataSource.manager, id);
  }

  async create(input: CreateRoleInput): Promise<RoleView> {
    const permissions = grantable(input.permissions);
    return this.tx.run(async ({ manager }) => {
      const role = await manager.save(
        manager.create(Role, {
          code: input.code,
          name: input.name.trim(),
          description: input.description?.trim() || null,
          isSystem: false,
        }),
      );
      await this.grant(manager, role.id, permissions);
      return this.view(manager, role.id);
    });
  }

  async update(id: string, input: UpdateRoleInput): Promise<RoleView> {
    const permissions = input.permissions && grantable(input.permissions);
    const affected: string[] = [];
    const view = await this.tx.run(async ({ manager }) => {
      const role = await this.lockRole(manager, id, input.version);
      if (role.code === SystemRole.SUPER_ADMIN) {
        throw DomainError.conflict(
          ErrorCode.ROLE_NOT_EDITABLE,
          'The super admin role cannot be changed',
        );
      }
      if (input.name !== undefined) role.name = input.name.trim();
      if (input.description !== undefined) role.description = input.description?.trim() || null;

      let changed = false;
      if (permissions) {
        const current = await manager.findBy(RolePermission, { roleId: id });
        const wanted = new Set<string>(permissions);
        const held = new Set(current.map((rp) => rp.permissionCode));
        const removed = current.filter((rp) => !wanted.has(rp.permissionCode));
        const added = permissions.filter((p) => !held.has(p));
        if (removed.length) await manager.remove(removed);
        await this.grant(manager, id, added);
        changed = removed.length > 0 || added.length > 0;
      }
      await manager.save(role);

      if (changed) {
        // Grants are separate rows: bump the role's version so stale edits conflict.
        await manager.query(
          `UPDATE roles SET version = version + 1, updated_at = now() WHERE id = $1`,
          [id],
        );
        const holders = (await manager.query(
          `SELECT staff_user_id FROM staff_user_roles WHERE role_id = $1`,
          [id],
        )) as { staff_user_id: string }[];
        affected.push(...holders.map((h) => h.staff_user_id));
        await this.access.bumpPermsVersion(manager, affected);
      }
      return this.view(manager, id);
    });
    // Holders keep their sessions; their next request carries the old perms_version,
    // fails, and the web app refreshes into a token with the new permissions.
    await this.access.refresh(affected);
    return view;
  }

  async remove(id: string, expectedVersion: number): Promise<void> {
    await this.tx.run(async ({ manager }) => {
      const role = await this.lockRole(manager, id, expectedVersion);
      if (role.isSystem) {
        throw DomainError.conflict(ErrorCode.ROLE_NOT_EDITABLE, 'System roles cannot be deleted');
      }
      const [{ n }] = (await manager.query(
        `SELECT count(*)::int AS n FROM staff_user_roles WHERE role_id = $1`,
        [id],
      )) as [{ n: number }];
      if (n > 0) {
        throw DomainError.conflict(
          ErrorCode.ROLE_IN_USE,
          'Remove this role from every staff member before deleting it',
        );
      }
      // Each grant is removed (and audited) before the role itself.
      await manager.remove(await manager.findBy(RolePermission, { roleId: id }));
      await manager.remove(role);
    });
  }

  private async grant(
    manager: EntityManager,
    roleId: string,
    permissions: string[],
  ): Promise<void> {
    for (const permissionCode of permissions) {
      await manager.save(manager.create(RolePermission, { roleId, permissionCode }));
    }
  }

  private async lockRole(
    manager: EntityManager,
    id: string,
    expectedVersion: number,
  ): Promise<Role> {
    const role = await manager.findOne(Role, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!role) throw DomainError.notFound('Role not found');
    if (role.version !== expectedVersion) {
      throw DomainError.conflict(
        ErrorCode.VERSION_CONFLICT,
        'The role was changed by someone else. Reload and try again.',
      );
    }
    return role;
  }

  private async view(manager: EntityManager, id: string): Promise<RoleView> {
    const role = await manager.findOneBy(Role, { id });
    if (!role) throw DomainError.notFound('Role not found');
    const [view] = await this.views(manager, [role]);
    return view!;
  }

  private async views(manager: EntityManager, roles: Role[]): Promise<RoleView[]> {
    if (!roles.length) return [];
    const ids = roles.map((r) => r.id);
    const grants = (await manager.query(
      `SELECT role_id, permission_code FROM role_permissions WHERE role_id = ANY($1::uuid[])`,
      [ids],
    )) as { role_id: string; permission_code: string }[];
    const counts = (await manager.query(
      `SELECT role_id, count(*)::int AS n FROM staff_user_roles WHERE role_id = ANY($1::uuid[]) GROUP BY role_id`,
      [ids],
    )) as { role_id: string; n: number }[];
    const countOf = new Map(counts.map((c) => [c.role_id, c.n]));
    return roles.map((role) => {
      const superAdmin = role.code === SystemRole.SUPER_ADMIN;
      const held = new Set(
        grants.filter((g) => g.role_id === role.id).map((g) => g.permission_code),
      );
      return {
        id: role.id,
        code: role.code,
        name: role.name,
        description: role.description,
        isSystem: role.isSystem,
        editable: !superAdmin,
        deletable: !role.isSystem,
        permissions: superAdmin ? [...ALL_PERMISSIONS] : ALL_PERMISSIONS.filter((p) => held.has(p)),
        staffCount: countOf.get(role.id) ?? 0,
        version: role.version,
        createdAt: role.createdAt,
        updatedAt: role.updatedAt,
      };
    });
  }
}

/** Validates requested permissions: known codes only, never SUPER_ADMIN-only ones. */
function grantable(requested: string[]): Permission[] {
  const unique = [...new Set(requested)];
  const unknown = unique.filter((p) => !isPermission(p));
  if (unknown.length) {
    throw new DomainError(
      ErrorCode.VALIDATION_FAILED,
      'Unknown permission',
      HttpStatus.BAD_REQUEST,
      [{ field: 'permissions', message: `Unknown permission codes: ${unknown.join(', ')}` }],
    );
  }
  const forbidden = unique.filter((p) => !isGrantablePermission(p));
  if (forbidden.length) {
    throw new DomainError(
      ErrorCode.PERMISSION_NOT_GRANTABLE,
      'Super admin permissions cannot be granted to other roles',
      HttpStatus.BAD_REQUEST,
      [{ field: 'permissions', message: `Super admin only: ${forbidden.join(', ')}` }],
    );
  }
  return unique as Permission[];
}
