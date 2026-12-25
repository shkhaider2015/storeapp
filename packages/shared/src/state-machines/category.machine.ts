import { ActorType } from '../enums/actor-type';
import { CategoryStatus } from '../enums/statuses';
import { defineStateMachine } from './types';

const { STAFF } = ActorType;
const S = CategoryStatus;

/**
 * Category publishing. Before PUBLISH the service checks that the required Urdu fields
 * are filled (CLAUDE.md rule 23) and the caller holds `catalog.manage`.
 */
export const categoryMachine = defineStateMachine<CategoryStatus>({
  name: 'category',
  statuses: Object.values(CategoryStatus),
  initial: [S.DRAFT],
  terminal: [],
  transitions: [
    { from: S.DRAFT, to: S.PUBLISHED, event: 'PUBLISH', actors: [STAFF] },
    { from: S.PUBLISHED, to: S.DRAFT, event: 'UNPUBLISH', actors: [STAFF] },
  ],
});
