import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as Sentry from '@sentry/nestjs';
import {
  ActorType,
  ErrorCode,
  type Locale,
  StaffUserStatus,
  StatusEntityType,
  staffUserMachine,
  SystemRole,
} from '@storeapp/shared';
import { Brackets, DataSource, type EntityManager, In } from 'typeorm';
import { Audience } from '../../../core/auth/auth.constants';
import { SessionStore } from '../../../core/auth/session.store';
import { StaffAccessService } from '../../../core/auth/staff-access.service';
import { likeTerm } from '../../../core/database/like';
import { DomainError } from '../../../core/http/domain-error';
import { Paginated } from '../../../core/http/paginated';
import { StateMachineService } from '../../../core/state-machine/state-machine.service';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { Role } from '../entities/role.entity';
import { StaffUserRole } from '../entities/staff-user-role.entity';
import { StaffUser } from '../entities/staff-user.entity';
import { StaffInvitedEvent, StaffLinkRequestedEvent } from '../events/staff.events';
import { assertAnotherSuperAdmin, lockSuperAdminChanges } from './super-admin.guard';

export interface RoleRef {
  id: string;
  code: string;
  name: string;
}

export interface StaffUserView {
  id: string;
  fullName: string;
  email: string;
  phoneE164: string | null;
  status: StaffUserStatus;
  preferredLocale: Locale;
  passwordChangeRequired: boolean;
  lastLoginAt: Date | null;
  lockedUntil: Date | null;
  roles: RoleRef[];
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface StaffListQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: StaffUserStatus;
  roleId?: string;
}

export interface InviteStaffInput {
  fullName: string;
  email: string;
  phoneE164?: string | null;
  preferredLocale?: Locale;
  roleIds: string[];
}

export interface UpdateStaffInput {
  version: number;
  fullName?: string;
  phoneE164?: string | null;
  preferredLocale?: Locale;
  roleIds?: string[];
}

/**
 * Staff accounts managed by SUPER_ADMIN (`staff.manage`, docs/04-permissions.md).
 * Changing someone's roles or deactivating them bumps perms_version and ends their
 * sessions, so access changes immediately (CLAUDE.md rule 14). Nobody can change their
 * own roles or status, and the last active SUPER_ADMIN cannot be removed.
 */
@Injectable()
export class StaffService {
  private readonly logger = new Logger(StaffService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly stateMachine: StateMachineService,
    private readonly sessions: SessionStore,
    private readonly access: StaffAccessService,
  ) {}

  async list(query: StaffListQuery): Promise<Paginated<StaffUserView>> {
    const qb = this.dataSource.manager
      .createQueryBuilder(StaffUser, 'u')
      .orderBy('u.fullName', 'ASC')
      .addOrderBy('u.id', 'ASC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize);
    if (query.status) qb.andWhere('u.status = :status', { status: query.status });
    if (query.search) {
      const term = likeTerm(query.search);
      qb.andWhere(
        new Brackets((w) => {
          w.where('u.fullName ILIKE :term', { term }).orWhere('u.email ILIKE :term', { term });
        }),
      );
    }
    if (query.roleId) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM staff_user_roles f WHERE f.staff_user_id = u.id AND f.role_id = :roleId)',
        { roleId: query.roleId },
      );
    }
    const [users, total] = await qb.getManyAndCount();
    const roles = await this.rolesOf(
      this.dataSource.manager,
      users.map((u) => u.id),
    );
    return new Paginated(
      users.map((u) => toView(u, roles.get(u.id) ?? [])),
      { page: query.page, pageSize: query.pageSize, total },
    );
  }

  async get(id: string): Promise<StaffUserView> {
    return this.view(this.dataSource.manager, id);
  }

  async invite(input: InviteStaffInput, actorId: string): Promise<StaffUserView> {
    const view = await this.tx.run(async (tx) => {
      const { manager } = tx;
      const roles = await this.findRoles(manager, input.roleIds);
      const user = await manager.save(
        manager.create(StaffUser, {
          fullName: input.fullName.trim(),
          email: input.email.trim().toLowerCase(),
          phoneE164: input.phoneE164 ?? null,
          preferredLocale: input.preferredLocale ?? 'en',
          status: StaffUserStatus.INVITED,
          passwordHash: null,
          createdBy: actorId,
        }),
      );
      await this.assignRoles(manager, user.id, roles, actorId);
      tx.publishAfterCommit(new StaffInvitedEvent(user.id));
      return this.view(manager, user.id);
    });
    return view;
  }

  async update(id: string, input: UpdateStaffInput, actorId: string): Promise<StaffUserView> {
    if (input.roleIds && id === actorId) {
      throw selfActionForbidden('You cannot change your own roles');
    }
    let rolesChanged = false;
    const view = await this.tx.run(async ({ manager }) => {
      if (input.roleIds) await lockSuperAdminChanges(manager);
      const user = await this.lockUser(manager, id, input.version);

      if (input.fullName !== undefined) user.fullName = input.fullName.trim();
      if (input.phoneE164 !== undefined) user.phoneE164 = input.phoneE164;
      if (input.preferredLocale !== undefined) user.preferredLocale = input.preferredLocale;
      await manager.save(user);

      if (input.roleIds) {
        const next = await this.findRoles(manager, input.roleIds);
        const current = (await this.rolesOf(manager, [id])).get(id) ?? [];
        const removesSuperAdmin =
          current.some((r) => r.code === SystemRole.SUPER_ADMIN) &&
          !next.some((r) => r.code === SystemRole.SUPER_ADMIN);
        if (removesSuperAdmin && user.status === StaffUserStatus.ACTIVE) {
          await assertAnotherSuperAdmin(manager, id);
        }
        rolesChanged = await this.replaceRoles(manager, id, current, next, actorId);
        if (rolesChanged) await this.access.bumpPermsVersion(manager, [id]);
      }
      return this.view(manager, id);
    });
    if (rolesChanged) await this.endAccess(id);
    return view;
  }

  async deactivate(id: string, actorId: string): Promise<StaffUserView> {
    if (id === actorId) throw selfActionForbidden('You cannot deactivate yourself');
    const view = await this.tx.run(async (tx) => {
      await lockSuperAdminChanges(tx.manager);
      const user = await this.lockUser(tx.manager, id);
      if (user.status === StaffUserStatus.ACTIVE) {
        const roles = (await this.rolesOf(tx.manager, [id])).get(id) ?? [];
        if (roles.some((r) => r.code === SystemRole.SUPER_ADMIN)) {
          await assertAnotherSuperAdmin(tx.manager, id);
        }
      }
      await this.transition(tx, user, 'DEACTIVATE', actorId);
      await this.access.bumpPermsVersion(tx.manager, [id]);
      return this.view(tx.manager, id);
    });
    await this.endAccess(id);
    return view;
  }

  async reactivate(id: string, actorId: string): Promise<StaffUserView> {
    if (id === actorId) throw selfActionForbidden('You cannot reactivate yourself');
    const view = await this.tx.run(async (tx) => {
      const user = await this.lockUser(tx.manager, id);
      // Someone who never set a password goes back to INVITED and needs a new invite.
      const event = user.passwordHash ? 'REACTIVATE' : 'REACTIVATE_INVITE';
      user.failedLoginCount = 0;
      user.lockedUntil = null;
      await tx.manager.save(user);
      await this.transition(tx, user, event, actorId);
      await this.access.bumpPermsVersion(tx.manager, [id]);
      return this.view(tx.manager, id);
    });
    await this.access.refresh([id]);
    return view;
  }

  /** Emails a password reset link, or a new invite to someone who has not accepted theirs. */
  async sendAccessLink(id: string): Promise<void> {
    await this.tx.run(async (tx) => {
      const user = await tx.manager.findOneBy(StaffUser, { id });
      if (!user) throw DomainError.notFound('Staff user not found');
      if (user.status === StaffUserStatus.DEACTIVATED) {
        throw DomainError.conflict(
          ErrorCode.INVALID_STATUS_TRANSITION,
          'Reactivate the account before sending a link',
        );
      }
      tx.publishAfterCommit(new StaffLinkRequestedEvent(id));
    });
  }

  /** Contact details for emails; null when the account does not exist. */
  async findContact(
    id: string,
  ): Promise<Pick<StaffUser, 'id' | 'email' | 'fullName' | 'preferredLocale' | 'status'> | null> {
    return this.dataSource.manager.findOne(StaffUser, {
      where: { id },
      select: { id: true, email: true, fullName: true, preferredLocale: true, status: true },
    });
  }

  // --- helpers ---

  private async transition(tx: Tx, user: StaffUser, event: string, actorId: string) {
    await this.stateMachine.transition(tx, {
      machine: staffUserMachine,
      entityType: StatusEntityType.STAFF_USER,
      target: { table: 'staff_users', id: user.id },
      from: user.status,
      event,
      actor: { type: ActorType.STAFF, id: actorId },
    });
  }

  /** Ends every session and publishes the new access snapshot (after commit). */
  private async endAccess(id: string): Promise<void> {
    try {
      await this.sessions.revokeAll(Audience.STAFF, id);
    } catch (err) {
      // perms_version already changed, so access tokens fail and refreshes re-check status.
      this.logger.error({ err, staffUserId: id }, 'Session revocation failed');
      Sentry.captureException(err);
    }
    await this.access.refresh([id]);
  }

  private async lockUser(
    manager: EntityManager,
    id: string,
    expectedVersion?: number,
  ): Promise<StaffUser> {
    const user = await manager.findOne(StaffUser, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) throw DomainError.notFound('Staff user not found');
    if (expectedVersion !== undefined && user.version !== expectedVersion) {
      throw DomainError.conflict(
        ErrorCode.VERSION_CONFLICT,
        'The staff user was changed by someone else. Reload and try again.',
      );
    }
    return user;
  }

  private async findRoles(manager: EntityManager, ids: string[]): Promise<Role[]> {
    const unique = [...new Set(ids)];
    const roles = unique.length ? await manager.findBy(Role, { id: In(unique) }) : [];
    if (roles.length !== unique.length) {
      throw new DomainError(ErrorCode.VALIDATION_FAILED, 'Unknown role', HttpStatus.BAD_REQUEST, [
        { field: 'roleIds', message: 'One or more roles do not exist' },
      ]);
    }
    return roles;
  }

  private async assignRoles(
    manager: EntityManager,
    staffUserId: string,
    roles: Role[],
    actorId: string,
  ): Promise<void> {
    for (const role of roles) {
      // One save per row so each assignment gets its own audit entry.
      await manager.save(
        manager.create(StaffUserRole, { staffUserId, roleId: role.id, assignedBy: actorId }),
      );
    }
  }

  /** Applies the difference between the current and wanted roles. True if anything changed. */
  private async replaceRoles(
    manager: EntityManager,
    staffUserId: string,
    current: RoleRef[],
    next: Role[],
    actorId: string,
  ): Promise<boolean> {
    const nextIds = new Set(next.map((r) => r.id));
    const currentIds = new Set(current.map((r) => r.id));
    const removed = current.filter((r) => !nextIds.has(r.id));
    const added = next.filter((r) => !currentIds.has(r.id));
    if (removed.length) {
      const rows = await manager.findBy(StaffUserRole, {
        staffUserId,
        roleId: In(removed.map((r) => r.id)),
      });
      await manager.remove(rows);
    }
    await this.assignRoles(manager, staffUserId, added, actorId);
    return removed.length > 0 || added.length > 0;
  }

  private async rolesOf(
    manager: EntityManager,
    userIds: string[],
  ): Promise<Map<string, RoleRef[]>> {
    const map = new Map<string, RoleRef[]>();
    if (!userIds.length) return map;
    const rows = (await manager.query(
      `SELECT ur.staff_user_id, r.id, r.code, r.name
         FROM staff_user_roles ur JOIN roles r ON r.id = ur.role_id
        WHERE ur.staff_user_id = ANY($1::uuid[])
        ORDER BY r.code`,
      [userIds],
    )) as { staff_user_id: string; id: string; code: string; name: string }[];
    for (const row of rows) {
      const list = map.get(row.staff_user_id) ?? [];
      list.push({ id: row.id, code: row.code, name: row.name });
      map.set(row.staff_user_id, list);
    }
    return map;
  }

  private async view(manager: EntityManager, id: string): Promise<StaffUserView> {
    const user = await manager.findOneBy(StaffUser, { id });
    if (!user) throw DomainError.notFound('Staff user not found');
    const roles = await this.rolesOf(manager, [id]);
    return toView(user, roles.get(id) ?? []);
  }
}

function toView(user: StaffUser, roles: RoleRef[]): StaffUserView {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phoneE164: user.phoneE164,
    status: user.status,
    preferredLocale: user.preferredLocale,
    passwordChangeRequired: user.passwordChangeRequired,
    lastLoginAt: user.lastLoginAt,
    lockedUntil: user.lockedUntil && user.lockedUntil > new Date() ? user.lockedUntil : null,
    roles,
    version: user.version,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function selfActionForbidden(message: string): DomainError {
  return new DomainError(ErrorCode.SELF_ACTION_FORBIDDEN, message, HttpStatus.FORBIDDEN);
}
