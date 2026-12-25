import { AttributeType, CATEGORY_BILINGUAL_FIELDS, ErrorCode } from '@storeapp/shared';
import { DomainError } from '../../../core/http/domain-error';
import { type CreateValueInput, valueFields } from './attributes.service';
import { assertUrduComplete, assignDefined, sameIds } from './catalog-rules';

function thrown(run: () => unknown): DomainError {
  try {
    run();
  } catch (error) {
    if (error instanceof DomainError) return error;
    throw error;
  }
  throw new Error('Expected a DomainError');
}

describe('assertUrduComplete', () => {
  it('names every missing Urdu field', () => {
    const error = thrown(() =>
      assertUrduComplete({ nameEn: 'Shirts', descriptionEn: 'Cotton' }, CATEGORY_BILINGUAL_FIELDS),
    );
    expect(error.code).toBe(ErrorCode.URDU_REQUIRED);
    expect(error.details?.map((d) => d.field)).toEqual(['nameUr', 'descriptionUr']);
  });
});

describe('sameIds', () => {
  it.each([
    [['a', 'b'], ['b', 'a'], true],
    [['a'], ['a', 'b'], false],
    [['a', 'c'], ['a', 'b'], false],
    [['a', 'a'], ['a', 'b'], false],
    [[], [], true],
  ])('%j vs %j → %s', (ids, current, same) => {
    expect(sameIds(ids, current)).toBe(same);
  });
});

it('assignDefined keeps nulls and skips undefined', () => {
  const target: { a: number | null; b: number | null } = { a: 1, b: 2 };
  assignDefined(target, { a: null, b: undefined });
  expect(target).toEqual({ a: null, b: 2 });
});

describe('valueFields', () => {
  const T = AttributeType;

  it('makes the code and both labels of a number from the number', () => {
    expect(valueFields(T.NUMBER, { numericValue: 2.5 })).toEqual({
      code: '2_5',
      labelEn: '2.5',
      labelUr: '2.5',
      colorHex: null,
      numericValue: 2.5,
    });
  });

  it('stores colours in upper case', () => {
    const fields = valueFields(T.COLOR_SWATCH, {
      code: 'red',
      labelEn: 'Red',
      colorHex: '#ff00aa',
    });
    expect(fields).toMatchObject({ code: 'red', labelUr: null, colorHex: '#FF00AA' });
  });

  it.each<[AttributeType, CreateValueInput, string]>([
    [T.NUMBER, {}, 'numericValue'],
    [T.NUMBER, { numericValue: 5, labelEn: 'Five' }, 'labelEn'],
    [T.SELECT, { labelEn: 'Small' }, 'code'],
    [T.SELECT, { code: 's' }, 'labelEn'],
    [T.SELECT, { code: 's', labelEn: 'Small', colorHex: '#000000' }, 'colorHex'],
    [T.SELECT, { code: 's', labelEn: 'Small', numericValue: 1 }, 'numericValue'],
    [T.COLOR_SWATCH, { code: 'red', labelEn: 'Red' }, 'colorHex'],
  ])('%s refuses %j because of %s', (type, input, field) => {
    const error = thrown(() => valueFields(type, input));
    expect(error.code).toBe(ErrorCode.VALIDATION_FAILED);
    expect(error.details?.[0]?.field).toBe(field);
  });
});
