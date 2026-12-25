import { AttributeType } from '@storeapp/shared';
import { specificationRows } from './product-attributes.service';

const of = (type: AttributeType) => ({ id: 'a', type, isActive: true });
const usable = (id: string) => id !== 'off';
const run = (input: object, type: AttributeType) =>
  specificationRows({ attributeId: 'a', ...input }, of(type), usable);

describe('specificationRows', () => {
  it('makes one row per chosen value', () => {
    expect(run({ valueIds: ['x', 'y'] }, AttributeType.SELECT)).toMatchObject([
      { attributeValueId: 'x', textEn: null, numberValue: null },
      { attributeValueId: 'y' },
    ]);
  });

  it('keeps text and numbers, zero included', () => {
    expect(run({ textEn: 'Hand wash' }, AttributeType.TEXT)).toMatchObject([
      { textEn: 'Hand wash', textUr: null, attributeValueId: null },
    ]);
    expect(run({ numberValue: 0 }, AttributeType.NUMBER)).toMatchObject([{ numberValue: 0 }]);
  });

  it.each([
    [{ textEn: 'x' }, AttributeType.SELECT, 'textEn'],
    [{ valueIds: ['x'], numberValue: 1 }, AttributeType.SELECT, 'numberValue'],
    [{ textUr: 'x' }, AttributeType.TEXT, 'textEn'],
    [{ valueIds: [] }, AttributeType.COLOR_SWATCH, 'valueIds'],
    [{ numberValue: null }, AttributeType.NUMBER, 'numberValue'],
    [{ valueIds: ['x', 'off'] }, AttributeType.SELECT, 'valueIds.1'],
  ])('%j does not fit %s', (input, type, field) => {
    expect(run(input, type)).toMatchObject({ field });
  });

  it('needs an attribute of the category', () => {
    expect(specificationRows({ attributeId: 'a' }, undefined, usable)).toMatchObject({
      field: 'attributeId',
    });
  });
});
