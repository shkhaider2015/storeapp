import { rangeSchema } from './storefront';
import { testT } from './test-translator';

describe('rangeSchema', () => {
  const schema = rangeSchema(testT);

  it.each([
    [{ min: '', max: '' }, null],
    [{ min: '10', max: '' }, null],
    [{ min: '9', max: '10.5' }, null],
    [{ min: '11', max: '10' }, 'rangeOrder'],
    [{ min: 'ten', max: '' }, 'number'],
    [{ min: '', max: '-5' }, 'number'],
  ])('%j → %s', async (values, error) => {
    const result = await schema.validate(values).then(
      () => null,
      (err: Error) => err.message,
    );
    expect(result).toBe(error);
  });
});
