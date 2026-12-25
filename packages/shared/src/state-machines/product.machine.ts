import { ActorType } from '../enums/actor-type';
import { ProductStatus, VariantStatus } from '../enums/statuses';
import { defineStateMachine } from './types';

const { STAFF } = ActorType;
const S = ProductStatus;

/**
 * Product publishing. Before PUBLISH the service checks `productIssues`: Urdu text,
 * required specifications and axes, and an active variant (CLAUDE.md rule 23).
 */
export const productMachine = defineStateMachine<ProductStatus>({
  name: 'product',
  statuses: Object.values(ProductStatus),
  initial: [S.DRAFT],
  terminal: [],
  transitions: [
    { from: S.DRAFT, to: S.PUBLISHED, event: 'PUBLISH', actors: [STAFF] },
    { from: S.PUBLISHED, to: S.DRAFT, event: 'UNPUBLISH', actors: [STAFF] },
    { from: S.DRAFT, to: S.ARCHIVED, event: 'ARCHIVE', actors: [STAFF] },
    { from: S.PUBLISHED, to: S.ARCHIVED, event: 'ARCHIVE', actors: [STAFF] },
    { from: S.ARCHIVED, to: S.DRAFT, event: 'RESTORE', actors: [STAFF] },
  ],
});

/** Whether one combination is for sale. Disabling keeps its stock and history. */
export const variantMachine = defineStateMachine<VariantStatus>({
  name: 'product_variant',
  statuses: Object.values(VariantStatus),
  initial: [VariantStatus.ACTIVE],
  terminal: [],
  transitions: [
    { from: VariantStatus.ACTIVE, to: VariantStatus.DISABLED, event: 'DISABLE', actors: [STAFF] },
    { from: VariantStatus.DISABLED, to: VariantStatus.ACTIVE, event: 'ENABLE', actors: [STAFF] },
  ],
});
