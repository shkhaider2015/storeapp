import { FulfillmentStage, Permission } from '@storeapp/shared';
import { firstStage, stageFromPath, stagePath, STAGES } from './stages';

describe('stages', () => {
  it('has an address for every stage, and reads it back', () => {
    for (const stage of STAGES) {
      expect(stageFromPath(stagePath(stage).split('/').at(-1)!)).toBe(stage);
    }
    expect(stageFromPath('PICK')).toBeNull();
    expect(stageFromPath('tasks')).toBeNull();
  });

  it('starts at the first stage somebody may work on', () => {
    expect(firstStage((p) => p === Permission.FULFILLMENT_PACK)).toBe(FulfillmentStage.PACK);
    expect(firstStage(() => true)).toBe(FulfillmentStage.PICK);
    expect(firstStage(() => false)).toBeNull();
  });
});
