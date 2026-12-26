import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { CustomerStatus, ErrorCode, type Locale } from '@storeapp/shared';
import { DataSource, type EntityManager, IsNull, Not } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { Customer } from '../entities/customer.entity';
import { CustomerIdentifierVerifiedEvent } from '../events/customer-identifier-verified.event';

export type Identifier = { email: string } | { phoneE164: string };

export interface EmailRegistration {
  email: string;
  fullName: string;
  passwordHash: string;
  preferredLocale: Locale;
}

/** Customer accounts and the identifiers they sign in with (docs/11-workflows.md §10). */
@Injectable()
export class CustomersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
  ) {}

  findById(id: string): Promise<Customer | null> {
    return this.dataSource.manager.findOneBy(Customer, { id, anonymizedAt: IsNull() });
  }

  async get(id: string): Promise<Customer> {
    const customer = await this.findById(id);
    if (!customer) throw DomainError.notFound('Account not found');
    return customer;
  }

  findByIdentifier(identifier: Identifier): Promise<Customer | null> {
    return this.dataSource.manager.findOneBy(Customer, { ...identifier, anonymizedAt: IsNull() });
  }

  async updateProfile(
    id: string,
    patch: Partial<Pick<Customer, 'fullName' | 'preferredLocale'>>,
  ): Promise<Customer> {
    return this.tx.run(async ({ manager }) => {
      const customer = await this.lock(manager, id);
      return manager.save(Object.assign(customer, patch));
    });
  }

  /**
   * An account waiting for its email to be confirmed, or null when the address already has a
   * confirmed one. Registering again replaces the waiting account's name and password, so
   * nobody can prepare an account for somebody else's address.
   */
  async registerEmail(input: EmailRegistration): Promise<Customer | null> {
    return this.tx.run(async ({ manager }) => {
      const existing = await manager.findOne(Customer, {
        where: { email: input.email, anonymizedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (existing?.emailVerifiedAt) return null;
      const customer = existing ?? manager.create(Customer, { status: CustomerStatus.ACTIVE });
      return manager.save(Object.assign(customer, input));
    });
  }

  /** The account of a phone number that was just proved, created if there is none. */
  async findOrCreateByPhone(
    phoneE164: string,
    preferredLocale: Locale,
  ): Promise<{ customer: Customer; isNew: boolean }> {
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      // Two tabs confirming at once must not both create the account.
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`customer:${phoneE164}`]);
      const existing = await manager.findOneBy(Customer, { phoneE164, anonymizedAt: IsNull() });
      if (existing) return { customer: existing, isNew: false };
      const customer = await manager.save(
        manager.create(Customer, {
          phoneE164,
          phoneVerifiedAt: new Date(),
          preferredLocale,
          status: CustomerStatus.ACTIVE,
        }),
      );
      tx.publishAfterCommit(new CustomerIdentifierVerifiedEvent(customer.id, { phoneE164 }));
      return { customer, isNew: true };
    });
  }

  /** Stores an email address its owner has just proved. */
  async setVerifiedEmail(id: string, email: string): Promise<Customer> {
    return this.tx.run(async (tx) => {
      const other = await tx.manager.findOne(Customer, {
        where: { email, id: Not(id), anonymizedAt: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (other?.emailVerifiedAt) throw inUse('email');
      // A registration nobody confirmed; it has no sign-in, addresses or orders.
      if (other) await tx.manager.remove(other);
      return this.setIdentifier(tx, id, { email, emailVerifiedAt: new Date() }, { email });
    });
  }

  /** Stores a phone number its owner has just proved. */
  async setVerifiedPhone(id: string, phoneE164: string): Promise<Customer> {
    return this.tx.run(async (tx) => {
      const other = await tx.manager.findOneBy(Customer, {
        phoneE164,
        id: Not(id),
        anonymizedAt: IsNull(),
      });
      if (other) throw inUse('phone');
      return this.setIdentifier(tx, id, { phoneE164, phoneVerifiedAt: new Date() }, { phoneE164 });
    });
  }

  private async setIdentifier(
    tx: Tx,
    id: string,
    patch: Partial<Customer>,
    identifier: Identifier,
  ): Promise<Customer> {
    const customer = await this.lock(tx.manager, id);
    const saved = await tx.manager.save(Object.assign(customer, patch));
    tx.publishAfterCommit(new CustomerIdentifierVerifiedEvent(id, identifier));
    return saved;
  }

  private async lock(manager: EntityManager, id: string): Promise<Customer> {
    const customer = await manager.findOne(Customer, {
      where: { id, anonymizedAt: IsNull() },
      lock: { mode: 'pessimistic_write' },
    });
    if (!customer) throw DomainError.notFound('Account not found');
    return customer;
  }
}

function inUse(field: 'email' | 'phone'): DomainError {
  return DomainError.conflict(ErrorCode.IDENTIFIER_IN_USE, 'Another account uses this', [
    { field },
  ]);
}
