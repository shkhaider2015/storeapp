import { Module } from '@nestjs/common';
import { QueuesModule } from '../../core/queues/queues.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MaintenanceProcessor } from './maintenance.processor';

/** Worker-only: scheduled housekeeping (audit partitions, stock ledger check; later retention). */
@Module({ imports: [QueuesModule, InventoryModule], providers: [MaintenanceProcessor] })
export class MaintenanceModule {}
