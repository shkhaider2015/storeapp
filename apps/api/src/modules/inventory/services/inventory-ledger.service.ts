import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface LedgerMismatch {
  variantId: string;
  sku: string;
  stock: number;
  ledger: number;
}

/** Reported per run; more than this is one problem, not many. */
const MISMATCHES_MAX = 50;

/** The nightly check that every variant's stock equals the sum of its movements. */
@Injectable()
export class InventoryLedgerService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** One statement, so sales during the check cannot look like a mismatch. */
  async findMismatches(): Promise<LedgerMismatch[]> {
    return this.dataSource.query(
      `SELECT v.id AS "variantId", v.sku, v.stock, COALESCE(m.total, 0)::int AS ledger
         FROM product_variants v
         LEFT JOIN (SELECT variant_id, sum(quantity_delta) AS total
                      FROM inventory_movements GROUP BY variant_id) m ON m.variant_id = v.id
        WHERE v.stock <> COALESCE(m.total, 0)
        ORDER BY v.id
        LIMIT ${MISMATCHES_MAX}`,
    );
  }
}
