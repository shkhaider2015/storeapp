import { applyCouponSchema } from './cart';
import { testT } from './test-translator';

const schema = applyCouponSchema(testT);

describe('applyCouponSchema', () => {
  it('sends the code trimmed and in upper case', () => {
    expect(schema.validateSync({ code: ' eid-2027 ' })).toEqual({ code: 'EID-2027' });
  });

  it.each([
    ['', 'required'],
    ['ab', 'couponCode'],
    ['10% off', 'couponCode'],
  ])('refuses %j', (code, message) => {
    expect(() => schema.validateSync({ code })).toThrow(message);
  });
});
