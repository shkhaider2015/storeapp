import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { AddressLimits, ErrorCode } from '@storeapp/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { CitiesService } from '../../geography/cities.service';
import { CustomerAddress } from '../entities/customer-address.entity';
import { Customer } from '../entities/customer.entity';

export type AddressInput = Pick<
  CustomerAddress,
  | 'label'
  | 'fullName'
  | 'phoneE164'
  | 'cityId'
  | 'area'
  | 'addressLine1'
  | 'addressLine2'
  | 'landmark'
  | 'postalCode'
  | 'isDefault'
>;

/**
 * Saved addresses of one customer. Every call names the customer, and somebody else's
 * address is simply not found. The first address is the default; deleting the default
 * passes it on to the newest one left.
 */
@Injectable()
export class CustomerAddressesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly cities: CitiesService,
  ) {}

  list(customerId: string, manager = this.dataSource.manager): Promise<CustomerAddress[]> {
    return manager.find(CustomerAddress, {
      where: { customerId },
      relations: { city: true },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
  }

  async create(customerId: string, input: AddressInput): Promise<CustomerAddress> {
    await this.cities.assertActive(input.cityId);
    return this.change(customerId, async (manager, addresses) => {
      if (addresses.length >= AddressLimits.PER_CUSTOMER_MAX) {
        throw new DomainError(
          ErrorCode.ADDRESS_LIMIT_REACHED,
          'Delete an address before adding another',
          HttpStatus.CONFLICT,
        );
      }
      const isDefault = input.isDefault || !addresses.length;
      if (isDefault) await this.clearDefault(manager, addresses);
      const address = manager.create(CustomerAddress, { ...input, customerId, isDefault });
      return (await manager.save(address)).id;
    });
  }

  /** Replaces the address. The default stays the default until another one takes over. */
  async update(customerId: string, id: string, input: AddressInput): Promise<CustomerAddress> {
    await this.cities.assertActive(input.cityId);
    return this.change(customerId, async (manager, addresses) => {
      const address = this.pick(addresses, id);
      const isDefault = input.isDefault || address.isDefault;
      if (isDefault && !address.isDefault) await this.clearDefault(manager, addresses);
      await manager.save(Object.assign(address, input, { isDefault }));
      return id;
    });
  }

  async remove(customerId: string, id: string): Promise<void> {
    await this.tx.run(async ({ manager }) => {
      const addresses = await this.lock(manager, customerId);
      const address = this.pick(addresses, id);
      const wasDefault = address.isDefault;
      await manager.remove(address);
      const next = addresses.find((a) => a !== address);
      if (wasDefault && next) await manager.save(Object.assign(next, { isDefault: true }));
    });
  }

  private async change(
    customerId: string,
    work: (manager: EntityManager, addresses: CustomerAddress[]) => Promise<string>,
  ): Promise<CustomerAddress> {
    const id = await this.tx.run(async ({ manager }) =>
      work(manager, await this.lock(manager, customerId)),
    );
    return this.pick(await this.list(customerId), id);
  }

  /** The customer's addresses, newest first, with other changes to them held back. */
  private async lock(manager: EntityManager, customerId: string): Promise<CustomerAddress[]> {
    await manager.findOneOrFail(Customer, {
      where: { id: customerId },
      lock: { mode: 'pessimistic_write' },
    });
    return manager.find(CustomerAddress, {
      where: { customerId },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  private pick(addresses: CustomerAddress[], id: string): CustomerAddress {
    const address = addresses.find((a) => a.id === id);
    if (!address) throw DomainError.notFound('Address not found');
    return address;
  }

  /** Before the new default is saved: the database allows only one. */
  private async clearDefault(manager: EntityManager, addresses: CustomerAddress[]): Promise<void> {
    const current = addresses.find((a) => a.isDefault);
    if (current) await manager.save(Object.assign(current, { isDefault: false }));
  }
}
