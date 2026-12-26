import { AdminCancelReason, CouponDecision, OrderNoteKind } from '@storeapp/shared';
import {
  adminCancelSchema,
  confirmOrderSchema,
  coverageOverrideSchema,
  type EditableOrder,
  hasEdits,
  orderEditSchema,
  orderNoteSchema,
  toEditRequest,
  toEditValues,
} from './order-admin';
import { testT } from './test-translator';

const errorsOf = (schema: { validateSync(v: unknown, o: object): unknown }, value: object) => {
  try {
    schema.validateSync(value, { abortEarly: false });
    return [];
  } catch (err) {
    return (err as { inner: { path: string }[] }).inner.map((e) => e.path);
  }
};

const order: EditableOrder = {
  contact: { name: 'Ayesha Khan', phoneE164: '+923001234567', email: null },
  recipient: { fullName: 'Ayesha Khan', phoneE164: '+923001234567' },
  address: {
    cityId: 'lahore',
    area: null,
    addressLine1: 'House 12, Street 4',
    addressLine2: null,
    landmark: null,
    postalCode: null,
  },
  lines: [
    {
      id: 'item-1',
      variantId: 'shirt-m',
      sku: 'SHIRT-M',
      nameEn: 'Shirt',
      nameUr: 'قمیض',
      unitPrice: 100_000,
      quantity: 2,
    },
  ],
  amounts: { shippingFeeOverride: null, manualDiscount: 0 },
};

describe('toEditRequest', () => {
  it('asks for nothing when nothing changed', () => {
    const values = toEditValues(order);
    expect(toEditRequest(order, values)).toEqual({});
    expect(hasEdits(order, values)).toBe(false);
  });

  it('sends only what differs, with phones in E.164 and empty text as null', () => {
    const values = {
      ...toEditValues(order),
      contactName: '  Ayesha Malik ',
      contactPhone: '0300 7654321',
      contactEmail: 'Ayesha@Example.com',
      landmark: '  Near the park ',
      addressLine2: '',
    };
    expect(toEditRequest(order, values)).toEqual({
      contact: { name: 'Ayesha Malik', phone: '+923007654321', email: 'ayesha@example.com' },
      address: { landmark: 'Near the park' },
    });
  });

  it('sends changed quantities and new lines, and leaves out a new line taken off again', () => {
    const values = toEditValues(order);
    values.lines = [
      { ...values.lines[0]!, quantity: 0 },
      { ...values.lines[0]!, itemId: null, variantId: 'shirt-l', quantityBefore: 0, quantity: 1 },
      { ...values.lines[0]!, itemId: null, variantId: 'scarf', quantityBefore: 0, quantity: 0 },
    ];
    expect(toEditRequest(order, values).lines).toEqual([
      { itemId: 'item-1', quantity: 0 },
      { variantId: 'shirt-l', quantity: 1 },
    ]);
  });

  it('turns rupees into paisa, and an empty fee into the rate of the city', () => {
    const set = { ...order, amounts: { shippingFeeOverride: 15_000, manualDiscount: 5_000 } };
    expect(toEditValues(set)).toMatchObject({ shippingFee: '150', manualDiscount: '50' });
    const values = { ...toEditValues(set), shippingFee: '', manualDiscount: '' };
    expect(toEditRequest(set, values)).toEqual({ shippingFee: null, manualDiscount: 0 });
    const typed = { ...toEditValues(order), shippingFee: '1,250.50', manualDiscount: '100' };
    expect(toEditRequest(order, typed)).toEqual({ shippingFee: 125_050, manualDiscount: 10_000 });
  });

  it('counts removing the coupon as an edit, the other decisions only with one', () => {
    const remove = { ...toEditValues(order), couponDecision: CouponDecision.REMOVE };
    expect(hasEdits(order, remove)).toBe(true);
    const keep = { ...toEditValues(order), couponDecision: CouponDecision.KEEP, courierId: 'mock' };
    expect(hasEdits(order, keep)).toBe(false);
    expect(toEditRequest(order, keep)).toEqual({ couponDecision: 'KEEP', courierId: 'mock' });
  });
});

describe('order admin schemas', () => {
  it('needs a reason and at least one item to save an edit', () => {
    const values = toEditValues(order);
    expect(errorsOf(orderEditSchema(testT), values)).toEqual(['reason']);
    values.lines = [{ ...values.lines[0]!, quantity: 0 }];
    expect(errorsOf(orderEditSchema(testT), { ...values, reason: 'Asked' })).toEqual(['lines']);
    expect(
      errorsOf(orderEditSchema(testT), {
        ...toEditValues(order),
        reason: 'Asked',
        contactPhone: '123',
        shippingFee: 'ten',
      }).sort(),
    ).toEqual(['contactPhone', 'shippingFee']);
  });

  it('wants a note to confirm an order that needs a review', () => {
    expect(
      errorsOf(confirmOrderSchema(testT, { flagged: false }), { courierId: 'mock', note: '' }),
    ).toEqual([]);
    expect(
      errorsOf(confirmOrderSchema(testT, { flagged: true }), { courierId: 'mock', note: ' ' }),
    ).toEqual(['note']);
    expect(
      errorsOf(confirmOrderSchema(testT, { flagged: false }), { courierId: '', note: '' }),
    ).toEqual(['courierId']);
  });

  it('wants a note with OTHER as cancel reason, and with a written note', () => {
    expect(
      errorsOf(adminCancelSchema(testT), { reasonCode: AdminCancelReason.OTHER, note: '' }),
    ).toEqual(['note']);
    expect(
      errorsOf(adminCancelSchema(testT), {
        reasonCode: AdminCancelReason.DUPLICATE_ORDER,
        note: '',
      }),
    ).toEqual([]);
    expect(errorsOf(orderNoteSchema(testT), { kind: OrderNoteKind.NOTE, body: '' })).toEqual([
      'body',
    ]);
    expect(
      errorsOf(orderNoteSchema(testT), { kind: OrderNoteKind.CALL_UNREACHABLE, body: '' }),
    ).toEqual([]);
  });

  it('wants a reason for a courier override, not for clearing it', () => {
    expect(errorsOf(coverageOverrideSchema(testT), { override: 'BLOCK', reason: '' })).toEqual([
      'reason',
    ]);
    expect(errorsOf(coverageOverrideSchema(testT), { override: 'NONE', reason: '' })).toEqual([]);
  });
});
