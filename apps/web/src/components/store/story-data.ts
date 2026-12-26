import {
  AttributeType,
  CouponPaymentRestriction,
  CouponType,
  CustomerOrderStatus,
  DEFAULT_THEME,
  FilterDisplay,
  PaymentMethod,
  PaymentStatus,
} from '@storeapp/shared';
import { type CartCoupon, type CartLine } from '@/features/cart/cart-api';
import { type CheckoutQuote } from '@/features/checkout/checkout-api';
import { type Order } from '@/features/orders/orders-api';
import {
  type Facets,
  type StoreCategory,
  type StoreImage,
  type StoreProduct,
  type StoreProductCard,
  type StoreProductList,
} from '@/features/storefront/types';

/** Sample catalog records for stories (data, like the demo seeds; not UI text). */

// One grey pixel, stretched: stories load nothing from the network.
const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqGr4DwADqAHx0H9wJwAAAABJRU5ErkJggg==';

const image = (id: string): StoreImage => ({
  id,
  altEn: null,
  altUr: null,
  blurDataUrl: null,
  renditions: [{ name: 'small', width: 480, height: 480, webpUrl: PIXEL, jpegUrl: PIXEL }],
});

const category = (id: string, nameEn: string, nameUr: string, withImage = true): StoreCategory => ({
  id,
  slug: id,
  nameEn,
  nameUr,
  parentId: null,
  image: withImage ? image(`category-${id}`) : null,
});

export const storyCategories = [
  category('clothing', 'Clothing', 'ملبوسات'),
  category('perfume', 'Perfume', 'خوشبو'),
  category('accessories', 'Accessories', 'لوازمات', false),
];

const card = (
  id: string,
  nameEn: string,
  nameUr: string,
  rest: Partial<StoreProductCard> = {},
): StoreProductCard => ({
  id,
  slug: id,
  nameEn,
  nameUr,
  image: image(id),
  minPrice: 450_000,
  maxPrice: 450_000,
  compareAtPrice: null,
  inStock: true,
  ...rest,
});

export const storyCards = {
  plain: card('linen-kurta', 'Classic linen kurta', 'کلاسک لینن کرتا'),
  sale: card('oud', 'Oud Royal eau de parfum', 'عود رائل پرفیوم', {
    maxPrice: 890_000,
    compareAtPrice: 525_000,
  }),
  soldOut: card(
    'shawl',
    'Hand-embroidered winter shawl with a long name that wraps',
    'ہاتھ کی کڑھائی والی سردیوں کی شال جس کا نام لمبا ہے',
    { inStock: false, image: null },
  ),
};

export const storyFacets: Facets = {
  inStock: 9,
  price: { min: 150_000, max: 890_000 },
  attributes: [
    {
      code: 'color',
      nameEn: 'Colour',
      nameUr: 'رنگ',
      type: AttributeType.COLOR_SWATCH,
      unit: null,
      display: FilterDisplay.SWATCH,
      range: null,
      values: [
        {
          code: 'navy',
          labelEn: 'Navy',
          labelUr: 'نیوی',
          colorHex: DEFAULT_THEME.light.text,
          count: 4,
          selected: true,
        },
        {
          code: 'white',
          labelEn: 'White',
          labelUr: 'سفید',
          colorHex: DEFAULT_THEME.light.surface,
          count: 7,
          selected: false,
        },
      ],
    },
    {
      code: 'fabric',
      nameEn: 'Fabric',
      nameUr: 'کپڑا',
      type: AttributeType.SELECT,
      unit: null,
      display: FilterDisplay.CHECKBOX,
      range: null,
      values: [
        {
          code: 'linen',
          labelEn: 'Linen',
          labelUr: 'لینن',
          colorHex: null,
          count: 1,
          selected: false,
        },
        {
          code: 'cotton',
          labelEn: 'Cotton',
          labelUr: 'کاٹن',
          colorHex: null,
          count: 12,
          selected: false,
        },
      ],
    },
    {
      code: 'volume',
      nameEn: 'Volume',
      nameUr: 'مقدار',
      type: AttributeType.NUMBER,
      unit: 'ml',
      display: FilterDisplay.RANGE,
      range: { min: 30, max: 100 },
      values: [],
    },
  ],
};

export const storyList: StoreProductList = {
  items: Object.values(storyCards),
  page: 2,
  pageSize: 3,
  total: 27,
  facets: storyFacets,
};

export const storyProduct: StoreProduct = {
  id: 'linen-kurta',
  slug: 'linen-kurta',
  nameEn: 'Classic linen kurta',
  nameUr: 'کلاسک لینن کرتا',
  shortDescriptionEn: 'A light kurta for long summer days.',
  shortDescriptionUr: 'گرمیوں کے لمبے دنوں کے لیے ہلکا پھلکا کرتا۔',
  descriptionEn: null,
  descriptionUr: null,
  seoTitleEn: null,
  seoTitleUr: null,
  seoDescriptionEn: null,
  seoDescriptionUr: null,
  breadcrumbs: [storyCategories[0]!],
  images: [image('front'), image('back'), image('detail')],
  minPrice: 450_000,
  maxPrice: 480_000,
  inStock: true,
  isReturnable: true,
  axes: [
    {
      code: 'color',
      nameEn: 'Colour',
      nameUr: 'رنگ',
      type: AttributeType.COLOR_SWATCH,
      unit: null,
      values: [
        {
          id: 'navy',
          code: 'navy',
          labelEn: 'Navy',
          labelUr: 'نیوی',
          colorHex: DEFAULT_THEME.light.text,
        },
        {
          id: 'white',
          code: 'white',
          labelEn: 'White',
          labelUr: 'سفید',
          colorHex: DEFAULT_THEME.light.surface,
        },
      ],
    },
    {
      code: 'size',
      nameEn: 'Size',
      nameUr: 'سائز',
      type: AttributeType.SELECT,
      unit: null,
      values: [
        { id: 'm', code: 'm', labelEn: 'M', labelUr: 'میڈیم', colorHex: null },
        { id: 'l', code: 'l', labelEn: 'L', labelUr: 'لارج', colorHex: null },
        { id: 'xl', code: 'xl', labelEn: 'XL', labelUr: 'ایکس لارج', colorHex: null },
      ],
    },
  ],
  // White XL doesn't exist, navy L is sold out.
  variants: (
    [
      ['navy', 'm', true],
      ['navy', 'l', false],
      ['navy', 'xl', true],
      ['white', 'm', true],
      ['white', 'l', true],
    ] as const
  ).map(([color, size, inStock]) => ({
    id: `${color}-${size}`,
    sku: `KURTA-${color}-${size}`.toUpperCase(),
    price: size === 'xl' ? 480_000 : 450_000,
    compareAtPrice: color === 'white' ? 525_000 : null,
    inStock,
    valueIds: [color, size],
    imageIds: [color === 'navy' ? 'front' : 'back'],
  })),
  specifications: [],
  updatedAt: '2026-12-20T09:00:00.000Z',
};

export const storyCartLine: CartLine = {
  variantId: 'navy-m',
  sku: 'KURTA-NAVY-M',
  slug: 'linen-kurta',
  nameEn: 'Classic linen kurta',
  nameUr: 'کلاسک لینن کرتا',
  options: [
    { nameEn: 'Colour', nameUr: 'رنگ', labelEn: 'Navy', labelUr: 'نیوی', unit: null },
    { nameEn: 'Size', nameUr: 'سائز', labelEn: 'M', labelUr: 'میڈیم', unit: null },
  ],
  image: image('front'),
  quantity: 2,
  unitPrice: 450_000,
  compareAtPrice: 525_000,
  subtotal: 900_000,
  discount: 0,
  isReturnable: true,
  problem: null,
};

export const storyCoupon: CartCoupon = {
  code: 'WELCOME10',
  type: CouponType.PERCENTAGE,
  paymentMethodRestriction: CouponPaymentRestriction.ANY,
  problem: null,
  minOrderValue: null,
};

export const storyQuote: CheckoutQuote = {
  lines: [storyCartLine],
  itemCount: 2,
  coupon: storyCoupon,
  subtotal: 900_000,
  discountTotal: 90_000,
  shippingFee: 20_000,
  codFee: 5_000,
  total: 835_000,
  paymentMethods: [
    { method: PaymentMethod.ONLINE, available: true, problem: null, fee: 0 },
    { method: PaymentMethod.COD, available: true, problem: null, fee: 5_000 },
  ],
  phoneVerified: true,
  canPlaceOrder: true,
};

export const storyOrder: Order = {
  orderNumber: 'ORD-2026-000123',
  status: CustomerOrderStatus.PREPARING,
  placedAt: '2026-12-20T09:00:00.000Z',
  paymentMethod: PaymentMethod.COD,
  paymentStatus: PaymentStatus.COD_PENDING,
  total: 835_000,
  contactEmail: null,
  contactPhoneE164: '+923001234567',
  address: {
    fullName: 'Ayesha Khan',
    phoneE164: '+923001234567',
    cityEn: 'Lahore',
    cityUr: 'لاہور',
    area: 'Gulberg III',
    addressLine1: 'House 12, Street 4',
    addressLine2: null,
    landmark: null,
    postalCode: '54000',
  },
  customerNote: null,
  lines: [
    {
      id: 'line-1',
      slug: storyCartLine.slug,
      sku: storyCartLine.sku,
      nameEn: storyCartLine.nameEn,
      nameUr: storyCartLine.nameUr!,
      options: storyCartLine.options,
      image: storyCartLine.image,
      quantity: 2,
      unitPrice: 450_000,
      subtotal: 900_000,
      discount: 90_000,
      isReturnable: true,
    },
  ],
  subtotal: 900_000,
  discountTotal: 90_000,
  couponCode: 'WELCOME10',
  shippingFee: 20_000,
  codFee: 5_000,
  payUntil: null,
  lastAttempt: null,
  canPay: false,
  canSwitchToCod: false,
  codTotal: 835_000,
  canCancel: true,
  timeline: [
    { status: CustomerOrderStatus.PLACED, at: '2026-12-20T09:00:00.000Z' },
    { status: CustomerOrderStatus.CONFIRMED, at: '2026-12-20T11:30:00.000Z' },
    { status: CustomerOrderStatus.PREPARING, at: '2026-12-21T05:15:00.000Z' },
  ],
  trackingToken: 'story',
};
