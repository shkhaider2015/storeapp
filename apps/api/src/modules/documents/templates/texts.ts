import { type Locale, PaymentMethod } from '@storeapp/shared';

const en = {
  invoice: 'Invoice',
  packingSlip: 'Packing slip',
  orderNumber: 'Order',
  orderDate: 'Order date',
  billTo: 'Ordered by',
  shipTo: 'Deliver to',
  courier: 'Courier',
  trackingNumber: 'Tracking number',
  parcels: 'Parcels',
  item: 'Item',
  sku: 'SKU',
  quantity: 'Qty',
  price: 'Price',
  amount: 'Amount',
  subtotal: 'Subtotal',
  discount: 'Discount',
  shipping: 'Delivery',
  codFee: 'Cash on delivery fee',
  tax: 'Tax',
  total: 'Total',
  paid: 'Paid',
  refunded: 'Refunded',
  toCollect: 'To pay on delivery',
  paymentMethod: 'Payment',
  units: 'Units',
  contents: 'Please check the contents. Something missing or wrong? Contact us:',
  thanks: 'Thank you for your order.',
};

type Texts = Record<keyof typeof en, string>;

const ur: Texts = {
  invoice: 'انوائس',
  packingSlip: 'پیکنگ سلپ',
  orderNumber: 'آرڈر',
  orderDate: 'آرڈر کی تاریخ',
  billTo: 'آرڈر کرنے والا',
  shipTo: 'ڈیلیوری کا پتا',
  courier: 'کوریئر',
  trackingNumber: 'ٹریکنگ نمبر',
  parcels: 'پارسل',
  item: 'چیز',
  sku: 'SKU',
  quantity: 'تعداد',
  price: 'قیمت',
  amount: 'رقم',
  subtotal: 'ذیلی کل',
  discount: 'رعایت',
  shipping: 'ڈیلیوری',
  codFee: 'کیش آن ڈیلیوری فیس',
  tax: 'ٹیکس',
  total: 'کل رقم',
  paid: 'ادا شدہ',
  refunded: 'واپس کی گئی رقم',
  toCollect: 'ڈیلیوری پر ادائیگی',
  paymentMethod: 'ادائیگی',
  units: 'کل تعداد',
  contents: 'براہ کرم سامان چیک کر لیں۔ کچھ کم یا غلط ہے؟ ہم سے رابطہ کریں:',
  thanks: 'آپ کے آرڈر کا شکریہ۔',
};

/** What the papers say, in both languages (CLAUDE.md rule 20). */
export const DOCUMENT_TEXTS: Readonly<Record<Locale, Texts>> = { en, ur };

export const PAYMENT_METHOD_TEXTS: Readonly<Record<Locale, Record<PaymentMethod, string>>> = {
  en: { ONLINE: 'Online', COD: 'Cash on delivery' },
  ur: { ONLINE: 'آن لائن', COD: 'کیش آن ڈیلیوری' },
};
