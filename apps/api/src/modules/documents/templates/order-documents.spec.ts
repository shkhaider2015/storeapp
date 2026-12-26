import { OrderDocument, OrderStatus, PaymentMethod } from '@storeapp/shared';
import { type OrderItem } from '../../orders/entities/order-item.entity';
import { type Order } from '../../orders/entities/order.entity';
import { type OrderPaper, orderDocumentHtml } from './order-documents';
import { DOCUMENT_TEXTS } from './texts';

const order = {
  orderNumber: 'SA-1001',
  status: OrderStatus.CONFIRMED,
  createdAt: new Date('2026-12-26T20:30:00Z'),
  paymentMethod: PaymentMethod.COD,
  contactName: '<script>alert(1)</script>',
  contactPhoneE164: '+923001234567',
  contactEmail: null,
  shipFullName: 'Bilal & Sons',
  shipPhoneE164: '+923007654321',
  shipAddressLine1: 'House 7',
  shipAddressLine2: null,
  shipLandmark: null,
  shipArea: null,
  shipPostalCode: null,
  shipCityNameEn: 'Lahore',
  shipCityNameUr: 'لاہور',
  subtotal: 200_000,
  discountTotal: 10_000,
  shippingFee: 25_000,
  codFee: 0,
  taxTotal: 0,
  total: 215_000,
  paidTotal: 0,
  refundedTotal: 0,
} as unknown as Order;

const paper: OrderPaper = {
  store: {
    brandNameEn: 'Storeapp',
    brandNameUr: 'اسٹور ایپ',
    addressEn: 'Mall Road, Lahore',
    addressUr: null,
    contactEmail: 'help@example.com',
    contactPhoneE164: null,
  },
  order,
  items: [
    {
      sku: 'SHIRT-M',
      productNameEn: 'Shirt',
      productNameUr: 'قمیض',
      variantOptions: [{ labelEn: 'Medium', labelUr: 'درمیانہ', unit: null }],
      quantity: 2,
      unitPrice: 100_000,
      lineSubtotal: 200_000,
    } as unknown as OrderItem,
  ],
  shipment: { courierName: 'Mock Courier', trackingNumber: 'MCK1', parcels: 2 },
};
const text = (document: OrderDocument, locale: 'en' | 'ur', change: Partial<OrderPaper> = {}) =>
  orderDocumentHtml(document, { ...paper, ...change }, locale).text.replace(/\s+/g, ' ');

describe('order documents', () => {
  it('shows what the order costs and what is left to pay', () => {
    const page = text(OrderDocument.INVOICE, 'en');
    for (const part of ['SA-1001', '2,000', '100', '250', '2,150', '27 Dec 2026', 'Medium']) {
      expect(page).toContain(part);
    }
    expect(page).toContain(DOCUMENT_TEXTS.en.toCollect);
    // Lines that would say zero are left out.
    expect(page).not.toContain(DOCUMENT_TEXTS.en.tax);
    expect(page).not.toContain(DOCUMENT_TEXTS.en.codFee);
    expect(page).not.toMatch(/null|undefined|false/);
  });

  it('escapes what customers typed', () => {
    const page = text(OrderDocument.INVOICE, 'en');
    expect(page).not.toContain('<script>');
    expect(page).toContain('&lt;script&gt;');
    expect(page).toContain('Bilal &amp; Sons');
  });

  it('keeps prices off the packing slip', () => {
    const page = text(OrderDocument.PACKING_SLIP, 'en');
    for (const part of ['SHIRT-M', 'MCK1', 'Mock Courier']) expect(page).toContain(part);
    expect(page).not.toContain('2,000');
    expect(text(OrderDocument.PACKING_SLIP, 'en', { shipment: null })).not.toContain('MCK1');
  });

  it('speaks Urdu, and falls back to the English address of the store', () => {
    const page = text(OrderDocument.INVOICE, 'ur');
    for (const part of ['قمیض', 'درمیانہ', 'لاہور', 'اسٹور ایپ', DOCUMENT_TEXTS.ur.invoice]) {
      expect(page).toContain(part);
    }
    expect(page).toContain('Mall Road, Lahore');
    expect(page).toContain('<bdi dir="ltr">+923001234567</bdi>');
  });
});
