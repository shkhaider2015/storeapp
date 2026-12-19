import { Module } from '@nestjs/common';
import { QueuesModule } from '../../core/queues/queues.module';
import { MaintenanceProcessor } from './maintenance.processor';

/** Worker-only: scheduled housekeeping (audit partitions; later retention and ledger checks). */
@Module({ imports: [QueuesModule], providers: [MaintenanceProcessor] })
export class MaintenanceModule {}
