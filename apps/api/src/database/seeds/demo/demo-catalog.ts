import { AttributeRole, AttributeType, FilterDisplay } from '@storeapp/shared';

/**
 * The demo catalogs: clothing and perfume, in both languages (docs/08-implementation-plan.md,
 * Phase 7). Plain data; seed-demo.ts puts it through the real services.
 */

interface Bilingual {
  en: string;
  ur: string;
}

export interface DemoValue {
  /** NUMBER values have only a number. */
  code: string;
  label?: Bilingual;
  colorHex?: string;
  number?: number;
}

export interface DemoAttribute {
  code: string;
  name: Bilingual;
  type: AttributeType;
  unit?: string;
  filterDisplay: FilterDisplay;
  values: readonly DemoValue[];
}

export interface DemoCategory {
  slug: string;
  parent: string | null;
  name: Bilingual;
  attributes?: readonly {
    code: string;
    role: AttributeRole;
    isRequired: boolean;
    isFilterable: boolean;
  }[];
}

/** A value code, several, or text. */
type DemoSpecification = string | readonly string[] | Bilingual;

export interface DemoProduct {
  slug: string;
  category: string;
  name: Bilingual;
  short: Bilingual;
  description: Bilingual;
  /** Decides the placeholder picture. */
  shape: 'kurta' | 'shirt' | 'bottle';
  /** Picture colour of products without a colour choice. */
  tint?: string;
  /** Attribute code → value codes. Every combination becomes a variant. */
  axes: Readonly<Record<string, readonly string[]>>;
  /** In rupees, or by value code of the last axis. */
  price: number | Readonly<Record<string, number>>;
  compareAt?: number;
  weightGrams: number;
  /** Opening stock, taken in turn by the variants. */
  stock: readonly number[];
  specifications: Readonly<Record<string, DemoSpecification>>;
  isFeatured?: boolean;
}

const value = (code: string, en: string, ur: string, colorHex?: string): DemoValue => ({
  code,
  label: { en, ur },
  ...(colorHex && { colorHex }),
});
const number = (n: number): DemoValue => ({ code: String(n), number: n });

const { SELECT, COLOR_SWATCH, NUMBER, TEXT } = AttributeType;
const { VARIANT, SPECIFICATION } = AttributeRole;

export const DEMO_ATTRIBUTES: readonly DemoAttribute[] = [
  {
    code: 'color',
    name: { en: 'Colour', ur: 'رنگ' },
    type: COLOR_SWATCH,
    filterDisplay: FilterDisplay.SWATCH,
    values: [
      value('white', 'White', 'سفید', '#F5F5F0'),
      value('black', 'Black', 'سیاہ', '#1C1C1C'),
      value('navy', 'Navy', 'گہرا نیلا', '#1F2A44'),
      value('maroon', 'Maroon', 'میرون', '#6B1F2A'),
      value('olive', 'Olive', 'زیتونی', '#6B7043'),
      value('sky', 'Sky blue', 'آسمانی', '#8FB8DE'),
      value('beige', 'Beige', 'بیج', '#D8C3A5'),
      value('pink', 'Pink', 'گلابی', '#E3A6B8'),
    ],
  },
  {
    code: 'size',
    name: { en: 'Size', ur: 'سائز' },
    type: SELECT,
    filterDisplay: FilterDisplay.CHECKBOX,
    values: [
      value('s', 'Small', 'چھوٹا'),
      value('m', 'Medium', 'درمیانہ'),
      value('l', 'Large', 'بڑا'),
      value('xl', 'Extra large', 'بہت بڑا'),
    ],
  },
  {
    code: 'fabric',
    name: { en: 'Fabric', ur: 'کپڑا' },
    type: SELECT,
    filterDisplay: FilterDisplay.CHECKBOX,
    values: [
      value('cotton', 'Cotton', 'کاٹن'),
      value('lawn', 'Lawn', 'لان'),
      value('linen', 'Linen', 'لینن'),
      value('khaddar', 'Khaddar', 'کھدر'),
      value('wash-and-wear', 'Wash and wear', 'واش اینڈ ویئر'),
    ],
  },
  {
    code: 'fit',
    name: { en: 'Fit', ur: 'فٹنگ' },
    type: SELECT,
    filterDisplay: FilterDisplay.CHECKBOX,
    values: [
      value('regular', 'Regular', 'ریگولر'),
      value('slim', 'Slim', 'سلم'),
      value('relaxed', 'Relaxed', 'ڈھیلی'),
    ],
  },
  {
    code: 'care',
    name: { en: 'Care', ur: 'دیکھ بھال' },
    type: TEXT,
    filterDisplay: FilterDisplay.NONE,
    values: [],
  },
  {
    code: 'volume',
    name: { en: 'Volume', ur: 'مقدار' },
    type: NUMBER,
    unit: 'ml',
    filterDisplay: FilterDisplay.CHECKBOX,
    values: [number(30), number(50), number(100)],
  },
  {
    code: 'concentration',
    name: { en: 'Concentration', ur: 'خوشبو کی شدت' },
    type: SELECT,
    filterDisplay: FilterDisplay.CHECKBOX,
    values: [
      value('parfum', 'Parfum', 'پرفیوم'),
      value('edp', 'Eau de parfum', 'او ڈی پرفیوم'),
      value('edt', 'Eau de toilette', 'او ڈی ٹوائلٹ'),
      value('attar', 'Attar', 'عطر'),
    ],
  },
  {
    code: 'fragrance_notes',
    name: { en: 'Fragrance notes', ur: 'خوشبو کے نوٹس' },
    type: SELECT,
    filterDisplay: FilterDisplay.CHECKBOX,
    values: [
      value('oud', 'Oud', 'عود'),
      value('rose', 'Rose', 'گلاب'),
      value('jasmine', 'Jasmine', 'چنبیلی'),
      value('amber', 'Amber', 'عنبر'),
      value('musk', 'Musk', 'مشک'),
      value('sandalwood', 'Sandalwood', 'صندل'),
      value('citrus', 'Citrus', 'ترش پھل'),
      value('vanilla', 'Vanilla', 'ونیلا'),
    ],
  },
];

export const DEMO_CATEGORIES: readonly DemoCategory[] = [
  {
    slug: 'clothing',
    parent: null,
    name: { en: 'Clothing', ur: 'ملبوسات' },
    attributes: [
      { code: 'color', role: VARIANT, isRequired: false, isFilterable: true },
      { code: 'size', role: VARIANT, isRequired: true, isFilterable: true },
      { code: 'fabric', role: SPECIFICATION, isRequired: true, isFilterable: true },
      { code: 'fit', role: SPECIFICATION, isRequired: false, isFilterable: true },
      { code: 'care', role: SPECIFICATION, isRequired: false, isFilterable: false },
    ],
  },
  { slug: 'mens-kurtas', parent: 'clothing', name: { en: 'Men’s kurtas', ur: 'مردانہ کرتے' } },
  { slug: 'mens-shirts', parent: 'clothing', name: { en: 'Men’s shirts', ur: 'مردانہ قمیضیں' } },
  { slug: 'womens-kurtis', parent: 'clothing', name: { en: 'Women’s kurtis', ur: 'زنانہ کرتیاں' } },
  {
    slug: 'perfume',
    parent: null,
    name: { en: 'Perfume', ur: 'پرفیوم' },
    attributes: [
      { code: 'volume', role: VARIANT, isRequired: true, isFilterable: true },
      { code: 'concentration', role: SPECIFICATION, isRequired: true, isFilterable: true },
      { code: 'fragrance_notes', role: SPECIFICATION, isRequired: false, isFilterable: true },
    ],
  },
  { slug: 'perfume-men', parent: 'perfume', name: { en: 'For men', ur: 'مردوں کے لیے' } },
  { slug: 'perfume-women', parent: 'perfume', name: { en: 'For women', ur: 'خواتین کے لیے' } },
  { slug: 'attar', parent: 'perfume', name: { en: 'Attar', ur: 'عطریات' } },
];

const COLD_WASH: Bilingual = {
  en: 'Machine wash cold, iron on medium heat',
  ur: 'ٹھنڈے پانی میں مشین سے دھوئیں، درمیانی گرمی پر استری کریں',
};
const HAND_WASH: Bilingual = {
  en: 'Hand wash separately, dry in shade',
  ur: 'الگ ہاتھ سے دھوئیں، سائے میں سکھائیں',
};

export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  {
    slug: 'classic-linen-kurta',
    category: 'mens-kurtas',
    name: { en: 'Classic linen kurta', ur: 'کلاسک لینن کرتا' },
    short: {
      en: 'Breathable linen with a band collar',
      ur: 'بین کالر کے ساتھ ہوا دار لینن',
    },
    description: {
      en: 'A straight-cut kurta in soft linen, with side pockets and tonal buttons. Light enough for summer afternoons and smart enough for Friday prayers.',
      ur: 'نرم لینن کا سیدھی کٹائی والا کرتا، سائیڈ جیبوں اور ہم رنگ بٹنوں کے ساتھ۔ گرمیوں کی دوپہر کے لیے ہلکا اور جمعے کی نماز کے لیے موزوں۔',
    },
    shape: 'kurta',
    axes: { color: ['white', 'navy', 'olive'], size: ['s', 'm', 'l', 'xl'] },
    price: 3490,
    compareAt: 4290,
    weightGrams: 380,
    stock: [12, 18, 15, 4],
    specifications: { fabric: 'linen', fit: 'regular', care: COLD_WASH },
    isFeatured: true,
  },
  {
    slug: 'khaddar-winter-kurta',
    category: 'mens-kurtas',
    name: { en: 'Khaddar winter kurta', ur: 'کھدر کا سرمائی کرتا' },
    short: { en: 'Warm hand-feel khaddar', ur: 'گرم اور آرام دہ کھدر' },
    description: {
      en: 'Thick khaddar keeps the cold out without the weight of a jacket. Relaxed through the body, with a hidden button placket.',
      ur: 'موٹا کھدر جیکٹ کے وزن کے بغیر سردی سے بچاتا ہے۔ جسم پر ڈھیلا، چھپی ہوئی بٹن پٹی کے ساتھ۔',
    },
    shape: 'kurta',
    axes: { color: ['black', 'maroon'], size: ['m', 'l', 'xl'] },
    price: 3990,
    weightGrams: 520,
    stock: [9, 11, 0],
    specifications: { fabric: 'khaddar', fit: 'relaxed', care: HAND_WASH },
  },
  {
    slug: 'everyday-oxford-shirt',
    category: 'mens-shirts',
    name: { en: 'Everyday Oxford shirt', ur: 'روزمرہ آکسفورڈ قمیض' },
    short: { en: 'Cotton shirt for office and weekend', ur: 'دفتر اور چھٹی کے لیے کاٹن کی قمیض' },
    description: {
      en: 'A button-down shirt in cotton Oxford cloth that gets softer with every wash.',
      ur: 'کاٹن آکسفورڈ کپڑے کی بٹن ڈاؤن قمیض جو ہر دھلائی کے ساتھ مزید نرم ہوتی ہے۔',
    },
    shape: 'shirt',
    axes: { color: ['white', 'sky'], size: ['s', 'm', 'l', 'xl'] },
    price: 2790,
    weightGrams: 260,
    stock: [20, 24, 17, 8],
    specifications: { fabric: 'cotton', fit: 'slim', care: COLD_WASH },
    isFeatured: true,
  },
  {
    slug: 'wash-and-wear-formal-shirt',
    category: 'mens-shirts',
    name: { en: 'Wash and wear formal shirt', ur: 'واش اینڈ ویئر فارمل قمیض' },
    short: { en: 'Stays crisp without ironing', ur: 'بغیر استری کے بھی سلیقہ مند' },
    description: {
      en: 'A formal shirt that dries fast and needs no iron. Made for travel and long working days.',
      ur: 'جلد سوکھنے والی فارمل قمیض جسے استری کی ضرورت نہیں۔ سفر اور لمبے کام کے دنوں کے لیے۔',
    },
    shape: 'shirt',
    axes: { size: ['m', 'l', 'xl'] },
    tint: '#8FB8DE',
    price: 2490,
    weightGrams: 240,
    stock: [14, 3, 10],
    specifications: { fabric: 'wash-and-wear', fit: 'regular', care: COLD_WASH },
  },
  {
    slug: 'printed-lawn-kurti',
    category: 'womens-kurtis',
    name: { en: 'Printed lawn kurti', ur: 'پرنٹڈ لان کرتی' },
    short: { en: 'Light lawn for the hottest days', ur: 'سخت گرمی کے لیے ہلکی لان' },
    description: {
      en: 'An airy lawn kurti with three-quarter sleeves and a softly rounded hem.',
      ur: 'تین چوتھائی آستینوں اور گول دامن والی ہوا دار لان کی کرتی۔',
    },
    shape: 'kurta',
    axes: { color: ['pink', 'sky', 'beige'], size: ['s', 'm', 'l'] },
    price: 2290,
    compareAt: 2890,
    weightGrams: 210,
    stock: [16, 22, 13],
    specifications: { fabric: 'lawn', fit: 'relaxed', care: HAND_WASH },
    isFeatured: true,
  },
  {
    slug: 'cotton-straight-kurti',
    category: 'womens-kurtis',
    name: { en: 'Cotton straight kurti', ur: 'کاٹن کی سیدھی کرتی' },
    short: { en: 'Plain colours that go with everything', ur: 'سادہ رنگ جو ہر چیز کے ساتھ چلیں' },
    description: {
      en: 'A knee-length kurti in combed cotton. Wear it with trousers, jeans or a shalwar.',
      ur: 'کومبڈ کاٹن کی گھٹنوں تک کرتی۔ ٹراؤزر، جینز یا شلوار کے ساتھ پہنیں۔',
    },
    shape: 'kurta',
    axes: { color: ['black', 'maroon'], size: ['s', 'm', 'l'] },
    price: 1990,
    weightGrams: 250,
    stock: [0, 0, 0],
    specifications: { fabric: 'cotton', fit: 'regular', care: COLD_WASH },
  },
  {
    slug: 'oud-royal',
    category: 'perfume-men',
    name: { en: 'Oud Royal', ur: 'عود رائل' },
    short: { en: 'Deep oud over warm amber', ur: 'گرم عنبر پر گہرا عود' },
    description: {
      en: 'Smoky oud opens into amber and sandalwood, and stays close to the skin until the next morning.',
      ur: 'دھواں دار عود عنبر اور صندل میں کھلتا ہے اور اگلی صبح تک جلد پر رہتا ہے۔',
    },
    shape: 'bottle',
    tint: '#6B1F2A',
    axes: { volume: ['30', '50', '100'] },
    price: { '30': 3200, '50': 4800, '100': 7900 },
    weightGrams: 350,
    stock: [15, 12, 5],
    specifications: { concentration: 'parfum', fragrance_notes: ['oud', 'amber', 'sandalwood'] },
    isFeatured: true,
  },
  {
    slug: 'citrus-drive',
    category: 'perfume-men',
    name: { en: 'Citrus Drive', ur: 'سٹرس ڈرائیو' },
    short: { en: 'Fresh and easy for daytime', ur: 'دن کے لیے تازہ اور ہلکی خوشبو' },
    description: {
      en: 'Bright citrus on a clean musk base. A light everyday scent for the office.',
      ur: 'صاف مشک پر چمکتے ترش پھل۔ دفتر کے لیے روزمرہ کی ہلکی خوشبو۔',
    },
    shape: 'bottle',
    tint: '#8FB8DE',
    axes: { volume: ['50', '100'] },
    price: { '50': 2600, '100': 4200 },
    weightGrams: 320,
    stock: [25, 18],
    specifications: { concentration: 'edt', fragrance_notes: ['citrus', 'musk'] },
  },
  {
    slug: 'gulab-evening',
    category: 'perfume-women',
    name: { en: 'Gulab Evening', ur: 'گلاب ایوننگ' },
    short: { en: 'Damask rose with vanilla', ur: 'ونیلا کے ساتھ دمشقی گلاب' },
    description: {
      en: 'Fresh-cut rose softened with vanilla and musk. Made for weddings and long dinners.',
      ur: 'تازہ گلاب، ونیلا اور مشک کی نرمی کے ساتھ۔ شادیوں اور لمبی دعوتوں کے لیے۔',
    },
    shape: 'bottle',
    tint: '#E3A6B8',
    axes: { volume: ['30', '50', '100'] },
    price: { '30': 2900, '50': 4300, '100': 6900 },
    compareAt: 7900,
    weightGrams: 340,
    stock: [10, 14, 6],
    specifications: { concentration: 'edp', fragrance_notes: ['rose', 'vanilla', 'musk'] },
    isFeatured: true,
  },
  {
    slug: 'jasmine-breeze',
    category: 'perfume-women',
    name: { en: 'Jasmine Breeze', ur: 'چنبیلی بریز' },
    short: { en: 'White flowers after the rain', ur: 'بارش کے بعد سفید پھول' },
    description: {
      en: 'Night-blooming jasmine with a touch of citrus. Soft, bright and never heavy.',
      ur: 'رات کو کھلنے والی چنبیلی، ترش پھلوں کی ہلکی جھلک کے ساتھ۔ نرم، روشن اور کبھی بھاری نہیں۔',
    },
    shape: 'bottle',
    tint: '#F5F5F0',
    axes: { volume: ['50', '100'] },
    price: { '50': 3100, '100': 4900 },
    weightGrams: 330,
    stock: [2, 9],
    specifications: { concentration: 'edt', fragrance_notes: ['jasmine', 'citrus'] },
  },
  {
    slug: 'sandal-attar',
    category: 'attar',
    name: { en: 'Sandal attar', ur: 'صندل کا عطر' },
    short: { en: 'Alcohol-free sandalwood oil', ur: 'الکحل سے پاک صندل کا تیل' },
    description: {
      en: 'Pure sandalwood in oil, without alcohol. One drop on each wrist lasts all day.',
      ur: 'تیل میں خالص صندل، الکحل کے بغیر۔ ہر کلائی پر ایک قطرہ پورا دن چلتا ہے۔',
    },
    shape: 'bottle',
    tint: '#D8C3A5',
    axes: { volume: ['30'] },
    price: 1800,
    weightGrams: 120,
    stock: [30],
    specifications: { concentration: 'attar', fragrance_notes: ['sandalwood'] },
  },
  {
    slug: 'musk-amber-attar',
    category: 'attar',
    name: { en: 'Musk and amber attar', ur: 'مشک و عنبر عطر' },
    short: { en: 'Warm, sweet and long lasting', ur: 'گرم، میٹھا اور دیرپا' },
    description: {
      en: 'White musk blended with amber in a light oil. Alcohol-free.',
      ur: 'ہلکے تیل میں سفید مشک اور عنبر کا امتزاج۔ الکحل سے پاک۔',
    },
    shape: 'bottle',
    tint: '#6B7043',
    axes: { volume: ['30', '50'] },
    price: { '30': 1500, '50': 2300 },
    weightGrams: 130,
    stock: [18, 7],
    specifications: { concentration: 'attar', fragrance_notes: ['musk', 'amber'] },
  },
];
