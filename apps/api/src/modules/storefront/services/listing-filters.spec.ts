import { AttributeType, FilterDisplay } from '@storeapp/shared';
import { type StructureAttribute } from './catalog-structure';
import { parseAttributeFilters } from './listing-filters';

const attribute = (
  code: string,
  type: AttributeType,
  filterDisplay: FilterDisplay,
  values: string[] = [],
) =>
  ({
    id: `${code}-id`,
    code,
    type,
    filterDisplay,
    values: values.map((v) => ({ id: `${v}-id`, code: v })),
  }) as StructureAttribute;

const attributes = [
  attribute('color', AttributeType.COLOR_SWATCH, FilterDisplay.SWATCH, ['navy', 'red', 'white']),
  attribute('volume', AttributeType.NUMBER, FilterDisplay.CHECKBOX),
  attribute('length', AttributeType.NUMBER, FilterDisplay.RANGE),
];
const parse = (given: Record<string, string>) => parseAttributeFilters(given, attributes);

describe('parseAttributeFilters', () => {
  it('reads values, numbers and ranges', () => {
    expect(parse({ color: 'red,navy', volume: '100,2_5', length: '10-20.5' })).toEqual([
      { attributeId: 'color-id', valueIds: ['navy-id', 'red-id'] },
      { attributeId: 'volume-id', numbers: [2.5, 100] },
      { attributeId: 'length-id', range: { min: 10, max: 20.5 } },
    ]);
  });

  it('gives the same result whatever the order, so equal listings share a cache entry', () => {
    expect(parse({ volume: '100,50', color: 'red,navy' })).toEqual(
      parse({ color: 'navy,red,navy', volume: '50,100' }),
    );
  });

  it.each([
    [{ material: 'steel' }],
    [{ color: 'purple' }],
    [{ color: '' }],
    [{ volume: 'big' }],
    [{ length: '20-10' }],
    [{ constructor: 'navy' }],
  ])('ignores what it does not know: %j', (given) => {
    expect(parse(given as Record<string, string>)).toEqual([]);
  });

  it('keeps the known values of a filter', () => {
    expect(parse({ color: 'purple,red' })).toEqual([
      { attributeId: 'color-id', valueIds: ['red-id'] },
    ]);
  });
});
