import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { CustomerStatus } from '@storeapp/shared';
import { DataSource } from 'typeorm';

/**
 * Whether a customer may still use their session. Read from PostgreSQL on every
 * authenticated customer request: one primary-key lookup, and a suspension counts at once.
 */
@Injectable()
export class CustomerAccessService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async isActive(customerId: string): Promise<boolean> {
    const rows = (await this.dataSource.query(`SELECT status FROM customers WHERE id = $1`, [
      customerId,
    ])) as { status: CustomerStatus }[];
    return rows[0]?.status === CustomerStatus.ACTIVE;
  }
}
