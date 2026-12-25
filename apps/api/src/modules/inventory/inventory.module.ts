import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from '../catalog/entities/category.entity';
import { ProductVariant } from '../catalog/entities/product-variant.entity';
import { Product } from '../catalog/entities/product.entity';
import { AdminInventoryController } from './controllers/admin-inventory.controller';
import { InventoryMovement } from './entities/inventory-movement.entity';
import { InventoryLedgerService } from './services/inventory-ledger.service';
import { InventoryQueryService } from './services/inventory-query.service';
import { InventoryService } from './services/inventory.service';

/** Stock changes and the ledger (api and worker). */
@Module({
  // The worker has no CatalogModule: the entities a movement points at must be loaded here.
  imports: [TypeOrmModule.forFeature([InventoryMovement, ProductVariant, Product, Category])],
  providers: [InventoryService, InventoryQueryService, InventoryLedgerService],
  exports: [InventoryService, InventoryQueryService, InventoryLedgerService],
})
export class InventoryModule {}

/** `/admin/inventory` (api only). */
@Module({ imports: [InventoryModule], controllers: [AdminInventoryController] })
export class InventoryAdminModule {}
