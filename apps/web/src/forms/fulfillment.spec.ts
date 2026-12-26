import { FulfillmentLimits, Permission } from '@storeapp/shared';
import {
  allowedResolutions,
  cancelShipmentSchema,
  EMPTY_PACKAGE,
  mismatchItems,
  packagesSchema,
  packageValues,
  pickIssueSchema,
  resolveIssueSchema,
} from './fulfillment';
import { testT } from './test-translator';

const parcel = { weightGrams: 800, lengthCm: 30, widthCm: 20, heightCm: 10 };

describe('warehouse forms', () => {
  it('takes whole, positive sizes within the limits', () => {
    const schema = packagesSchema(testT);
    expect(schema.isValidSync({ packages: [parcel, parcel] })).toBe(true);
    for (const packages of [
      [],
      [EMPTY_PACKAGE],
      [{ ...parcel, weightGrams: 0 }],
      [{ ...parcel, heightCm: 1.5 }],
      [{ ...parcel, lengthCm: FulfillmentLimits.PACKAGE_SIDE_CM_MAX + 1 }],
      Array(FulfillmentLimits.PACKAGES_MAX + 1).fill(parcel),
    ]) {
      expect(schema.isValidSync({ packages })).toBe(false);
    }
  });

  it('starts with the parcels of the failed try, or the known weight', () => {
    expect(packageValues([], 450)).toEqual([{ ...EMPTY_PACKAGE, weightGrams: 450 }]);
    const earlier = [{ ...parcel, packageNo: 1 }];
    expect(packageValues(earlier, 450)).toEqual([parcel]);
  });

  it('reports at most the units of the line', () => {
    const schema = pickIssueSchema(testT, { max: 2 });
    expect(schema.isValidSync({ type: 'DAMAGED', quantity: 2, note: '' })).toBe(true);
    expect(schema.isValidSync({ type: 'DAMAGED', quantity: 3, note: '' })).toBe(false);
    expect(schema.isValidSync({ type: '', quantity: 1, note: '' })).toBe(false);
  });

  it('sends the marked lines only', () => {
    expect(mismatchItems({ a: '', b: 'MISSING' })).toEqual([
      { itemId: 'b', reason: 'MISSING', note: null },
    ]);
  });

  it('needs a variant to substitute and a note to wait', () => {
    const valid = (value: object) => resolveIssueSchema(testT).isValidSync(value);
    expect(valid({ resolution: 'FOUND', note: '' })).toBe(true);
    expect(valid({ resolution: 'SUBSTITUTED', note: '' })).toBe(false);
    expect(valid({ resolution: 'SUBSTITUTED', variantId: 'v', note: '' })).toBe(true);
    expect(valid({ resolution: 'WAIT_FOR_RESTOCK', note: ' ' })).toBe(false);
    expect(valid({ resolution: 'WAIT_FOR_RESTOCK', note: 'Friday' })).toBe(true);
    expect(valid({ resolution: '', note: '' })).toBe(false);
  });

  it('offers only what somebody may decide', () => {
    expect(allowedResolutions(() => false)).toEqual(['FOUND', 'WAIT_FOR_RESTOCK']);
    expect(allowedResolutions((p) => p === Permission.ORDERS_CANCEL)).toContain('ORDER_CANCELLED');
  });

  it('asks why a booking is cancelled', () => {
    expect(cancelShipmentSchema(testT).isValidSync({ note: ' ' })).toBe(false);
  });
});
