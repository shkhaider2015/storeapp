import { FulfillmentStage, type Permission, STAGE_RULES } from '@storeapp/shared';

/** Stages in the order an order goes through them. */
export const STAGES = Object.values(FulfillmentStage);

/** Whoever works in the warehouse holds one of these. */
export const STAGE_PERMISSIONS = STAGES.map((stage) => STAGE_RULES[stage].permission);

export const stagePath = (stage: FulfillmentStage) =>
  `/admin/fulfillment/${stage.toLowerCase()}` as const;

/** From the address: `pick` → PICK. */
export function stageFromPath(segment: string): FulfillmentStage | null {
  return STAGES.find((stage) => stage.toLowerCase() === segment) ?? null;
}

/** Where somebody who works in the warehouse starts. */
export function firstStage(has: (permission: Permission) => boolean): FulfillmentStage | null {
  return STAGES.find((stage) => has(STAGE_RULES[stage].permission)) ?? null;
}
