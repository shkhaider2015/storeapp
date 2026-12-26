import { PaymentMethod, PhoneRiskStatus } from '@storeapp/shared';
import { cancelOrderSchema, checkoutField, checkoutSchema, trackLookupSchema } from './checkout';
import { phoneRiskSchema } from './phone-risk';
import { testT } from './test-translator';

const errorsOf = (schema: { validateSync(v: unknown, o: object): unknown }, value: object) => {
  try {
    schema.validateSync(value, { abortEarly: false });
    return [];
  } catch (err) {
    return (err as { inner: { path: string }[] }).inner.map((e) => e.path);
  }
};

const order = {
  fullName: 'Ayesha Khan',
  phone: '0300 1234567',
  email: '',
  courierPhone: '',
  cityId: 'lahore',
  area: '',
  addressLine1: 'House 12, Street 4',
  addressLine2: '',
  landmark: '',
  postalCode: '',
  customerNote: '',
  paymentMethod: PaymentMethod.COD,
};

describe('checkout form', () => {
  const schema = checkoutSchema(testT);

  it('needs a name, mobile number, city and address, and nothing else', () => {
    expect(errorsOf(schema, order)).toEqual([]);
    const empty = { ...order, fullName: ' ', phone: '', cityId: '', addressLine1: '' };
    expect([...new Set(errorsOf(schema, empty))].sort()).toEqual([
      'addressLine1',
      'cityId',
      'fullName',
      'phone',
    ]);
  });

  it('checks what is optional once it is filled in', () => {
    const wrong = { ...order, email: 'ayesha@', courierPhone: '042 111', postalCode: '54' };
    expect(errorsOf(schema, wrong).sort()).toEqual(['courierPhone', 'email', 'postalCode']);
  });

  it('sends null for what was left empty', () => {
    expect(schema.cast(order)).toMatchObject({ email: null, area: null, customerNote: null });
  });

  it('finds the field an API error belongs to', () => {
    expect(['address.cityId', 'address.phone', 'phone'].map(checkoutField)).toEqual([
      'cityId',
      'courierPhone',
      'phone',
    ]);
  });
});

describe('order forms', () => {
  it('asks why an order is cancelled', () => {
    expect(errorsOf(cancelOrderSchema(testT), { reason: '', note: '' })).toContain('reason');
    expect(errorsOf(cancelOrderSchema(testT), { reason: 'OTHER', note: '' })).toEqual([]);
    // Ours, not a customer's.
    expect(errorsOf(cancelOrderSchema(testT), { reason: 'COD_NOT_CONFIRMED' })).toEqual(['reason']);
  });

  it('takes an order number as people type it', () => {
    const phone = '03001234567';
    for (const orderNumber of ['ORD-2026-000123', ' ord-2026-000123 ']) {
      expect(errorsOf(trackLookupSchema(testT), { orderNumber, phone })).toEqual([]);
    }
    expect(errorsOf(trackLookupSchema(testT), { orderNumber: '123', phone })).toEqual([
      'orderNumber',
    ]);
  });

  it('wants a reason to flag or block a phone number', () => {
    const phone = '03001234567';
    const { NORMAL, FLAGGED, BLOCKED } = PhoneRiskStatus;
    const check = (status: string, reason: string) =>
      errorsOf(phoneRiskSchema(testT), { phone, status, reason });
    expect(check(NORMAL, '')).toEqual([]);
    expect(check(FLAGGED, ' ')).toEqual(['reason']);
    expect(check(BLOCKED, '')).toEqual(['reason']);
    expect(check(BLOCKED, 'Refused at the door')).toEqual([]);
  });
});
