import { type DomainEvent } from '../../../core/state-machine/transaction.service';

/** Something about this product changed that customers may see. */
export class ProductChangedEvent implements DomainEvent {
  static readonly NAME = 'catalog.product_changed';
  readonly name = ProductChangedEvent.NAME;
  constructor(readonly productId: string) {}
}

/** The category tree, an attribute or one of its values changed. */
export class CatalogStructureChangedEvent implements DomainEvent {
  static readonly NAME = 'catalog.structure_changed';
  readonly name = CatalogStructureChangedEvent.NAME;
}
