import { type CityCoverage, CoverageOverride, Serviceability, serviceability } from './couriers';

const synced = (apiServiceable: boolean, apiCodAvailable: boolean): CityCoverage => ({
  apiServiceable,
  apiCodAvailable,
  adminOverride: null,
});

describe('serviceability', () => {
  it.each([
    ['never listed', null, false, Serviceability.NOT_SERVED],
    ['listed', synced(true, true), true, Serviceability.SERVED],
    ['listed, no cash, prepaid order', synced(true, false), false, Serviceability.SERVED],
    ['listed, no cash, COD order', synced(true, false), true, Serviceability.COD_NOT_AVAILABLE],
    ['dropped from the list', synced(false, false), false, Serviceability.NOT_SERVED],
    [
      'blocked by staff although listed',
      { ...synced(true, true), adminOverride: CoverageOverride.BLOCK },
      false,
      Serviceability.BLOCKED,
    ],
    [
      'allowed by staff, cash included',
      { ...synced(false, false), adminOverride: CoverageOverride.ALLOW },
      true,
      Serviceability.SERVED,
    ],
  ] as const)('%s', (_, coverage, cod, expected) => {
    expect(serviceability(coverage, { cod })).toBe(expected);
  });

  it('serves nothing with a courier that is switched off', () => {
    const allowed = { ...synced(true, true), adminOverride: CoverageOverride.ALLOW };
    expect(serviceability(allowed, { cod: false, available: false })).toBe(
      Serviceability.UNAVAILABLE,
    );
  });
});
