import {
  addressSchema,
  codeSchema,
  customerLoginSchema,
  customerPasswordSchema,
  phoneSchema,
} from './customer';
import { testT } from './test-translator';

const errorsOf = (schema: { validateSync(v: unknown, o: object): unknown }, value: object) => {
  try {
    schema.validateSync(value, { abortEarly: false });
    return [];
  } catch (err) {
    return (err as { inner: { path: string }[] }).inner.map((e) => e.path);
  }
};

describe('customer forms', () => {
  it.each([['0300 1234567'], ['+92 300-1234567'], ['923001234567']])('accepts %p', (phone) => {
    expect(errorsOf(phoneSchema(testT), { phone })).toEqual([]);
  });

  it.each([[''], ['12345'], ['042 35761234'], ['+14155238886']])('refuses %p', (phone) => {
    expect(errorsOf(phoneSchema(testT), { phone })).toContain('phone');
  });

  it('takes an email or a mobile number to sign in', () => {
    const schema = customerLoginSchema(testT);
    for (const identifier of ['a@b.co', '03001234567']) {
      expect(errorsOf(schema, { identifier, password: 'x' })).toEqual([]);
    }
    for (const identifier of ['a@', 'ayesha', '123']) {
      expect(errorsOf(schema, { identifier, password: 'x' })).toEqual(['identifier']);
    }
  });

  it('asks for a new password with the code only when resetting', () => {
    expect(errorsOf(codeSchema(testT, { withPassword: false }), { code: '123456' })).toEqual([]);
    expect(errorsOf(codeSchema(testT, { withPassword: false }), { code: '12345' })).toEqual([
      'code',
    ]);
    const reset = codeSchema(testT, { withPassword: true });
    expect(errorsOf(reset, { code: '123456' })).toEqual(
      expect.arrayContaining(['password', 'confirmPassword']),
    );
  });

  it('asks for the current password only when there is one', () => {
    const value = { newPassword: 'a-long-password', confirmPassword: 'a-long-password' };
    expect(errorsOf(customerPasswordSchema(testT, { hasPassword: false }), value)).toEqual([]);
    expect(errorsOf(customerPasswordSchema(testT, { hasPassword: true }), value)).toEqual([
      'currentPassword',
    ]);
  });

  it('needs a name, phone, city and first line for an address', () => {
    const empty = {
      label: '',
      fullName: '',
      phoneE164: '',
      cityId: '',
      area: '',
      addressLine1: '',
      addressLine2: '',
      landmark: '',
      postalCode: '',
      isDefault: false,
    };
    expect(new Set(errorsOf(addressSchema(testT), empty))).toEqual(
      new Set(['fullName', 'phoneE164', 'cityId', 'addressLine1']),
    );
    expect(errorsOf(addressSchema(testT), { ...empty, postalCode: '54' })).toContain('postalCode');
  });
});
