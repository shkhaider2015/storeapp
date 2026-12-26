import { AttributeType, CatalogLimits, Limits, SettingsLimits } from '@storeapp/shared';
import { type AnyObjectSchema, ValidationError } from 'yup';
import { changePasswordSchema, loginSchema, setPasswordSchema } from './auth';
import { attributeSchema, attributeValueSchema, categorySchema } from './catalog';
import { roleSchema } from './role';
import { operationalSchema, storeSchema } from './settings';
import { testT } from './test-translator';

/** `{ path: message }` for every failure, or `{}` when the values pass. */
async function errorsOf(schema: AnyObjectSchema, values: unknown): Promise<Record<string, string>> {
  try {
    await schema.validate(values, { abortEarly: false });
    return {};
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    return Object.fromEntries(error.inner.map((e) => [e.path ?? '', e.message]));
  }
}

const longPassword = 'x'.repeat(Limits.PASSWORD_MIN);

describe('auth schemas (limits from packages/shared)', () => {
  it('sign in needs a valid email and any password', async () => {
    expect(await errorsOf(loginSchema(testT), { email: ' a@b.pk ', password: '1' })).toEqual({});
    expect(await errorsOf(loginSchema(testT), { email: 'nope', password: '' })).toEqual({
      email: 'email',
      password: 'required',
    });
  });

  it('a new password has a length range and must be repeated', async () => {
    const range = `passwordLength ${JSON.stringify({ min: Limits.PASSWORD_MIN, max: Limits.PASSWORD_MAX })}`;
    expect(
      await errorsOf(setPasswordSchema(testT), { password: 'short', confirmPassword: 'other' }),
    ).toEqual({ password: range, confirmPassword: 'passwordMismatch' });
    expect(
      await errorsOf(setPasswordSchema(testT), {
        password: longPassword,
        confirmPassword: longPassword,
      }),
    ).toEqual({});
  });

  it('changing the password rejects the current one', async () => {
    expect(
      await errorsOf(changePasswordSchema(testT), {
        currentPassword: longPassword,
        newPassword: longPassword,
        confirmPassword: longPassword,
      }),
    ).toEqual({ newPassword: 'passwordSame' });
  });
});

describe('role schema', () => {
  it('checks the code format only when creating', async () => {
    const values = { code: 'bad code', name: 'Packer', permissions: [] };
    expect(await errorsOf(roleSchema(testT, { create: true }), values)).toEqual({
      code: 'roleCode',
    });
    expect(await errorsOf(roleSchema(testT, { create: false }), values)).toEqual({});
    expect(
      await errorsOf(roleSchema(testT, { create: true }), { ...values, code: 'NIGHT_PACKER' }),
    ).toEqual({});
  });
});

describe('operational settings schema', () => {
  const valid = {
    defaultShippingFee: '250',
    freeShippingThreshold: '',
    maxDeliveryAttempts: 3,
    codEnabled: true,
    codFee: '50.50',
    codMaxOrderValue: '',
    codReviewOrderValue: '',
    codAutoCancelHours: 72,
    returnWindowDays: 7,
    lowStockDefault: 5,
    stageSlaMinutes: { PENDING_CONFIRMATION: 240, CONFIRMED: null },
  };

  it('accepts rupee amounts and empty optional ones', async () => {
    expect(await errorsOf(operationalSchema(testT), valid)).toEqual({});
  });

  it('rejects bad amounts, out-of-range counts and non-positive SLA minutes', async () => {
    const { MAX_DELIVERY_ATTEMPTS_MIN: min, MAX_DELIVERY_ATTEMPTS_MAX: max } = SettingsLimits;
    expect(
      await errorsOf(operationalSchema(testT), {
        ...valid,
        defaultShippingFee: '12.345',
        codMaxOrderValue: '0',
        maxDeliveryAttempts: max + 1,
        stageSlaMinutes: { PICKING: 0 },
      }),
    ).toEqual({
      defaultShippingFee: 'money',
      codMaxOrderValue: `min ${JSON.stringify({ min: 1 })}`,
      maxDeliveryAttempts: `range ${JSON.stringify({ min, max })}`,
      'stageSlaMinutes.PICKING': `min ${JSON.stringify({ min: 1 })}`,
    });
  });
});

describe('store settings schema', () => {
  const valid = {
    brandNameEn: 'Storeapp',
    brandNameUr: 'اسٹور ایپ',
    defaultLocale: 'en',
    contactEmail: '',
    contactPhoneE164: '',
    whatsappE164: '+923001234567',
    addressEn: '',
    addressUr: '',
    orderNumberPrefix: 'SA',
    onlinePaymentWindowMinutes: 30,
    checkoutReservationMinutes: 15,
    ga4MeasurementId: '',
    metaPixelId: '',
    socialLinks: [{ network: 'instagram', url: 'https://instagram.com/storeapp' }],
  };

  it('accepts a complete store', async () => {
    expect(await errorsOf(storeSchema(testT), valid)).toEqual({});
  });

  it('checks formats with the shared patterns', async () => {
    expect(
      await errorsOf(storeSchema(testT), {
        ...valid,
        whatsappE164: '03001234567',
        orderNumberPrefix: 'sa-',
        ga4MeasurementId: 'UA-1234',
        metaPixelId: '12',
      }),
    ).toEqual({
      whatsappE164: 'phone',
      orderNumberPrefix: 'orderNumberPrefix',
      ga4MeasurementId: 'ga4MeasurementId',
      metaPixelId: 'metaPixelId',
    });
  });

  it('wants https links and each network once', async () => {
    expect(
      await errorsOf(storeSchema(testT), {
        ...valid,
        socialLinks: [
          { network: 'instagram', url: 'http://instagram.com/storeapp' },
          { network: 'instagram', url: 'https://instagram.com/other' },
        ],
      }),
    ).toEqual({ 'socialLinks[0].url': 'httpsUrl', socialLinks: 'duplicateNetwork' });
  });
});

describe('catalog schemas', () => {
  const category = {
    nameEn: 'Shirts',
    nameUr: '',
    slug: 'shirts',
    descriptionEn: 'Cotton',
    descriptionUr: '',
    imageId: null,
    returnable: 'inherit',
    isActive: true,
  };

  it('a draft category may miss Urdu, a published one may not', async () => {
    expect(await errorsOf(categorySchema(testT, { published: false }), category)).toEqual({});
    expect(await errorsOf(categorySchema(testT, { published: true }), category)).toEqual({
      nameUr: 'urduRequired',
      descriptionUr: 'urduRequired',
    });
  });

  it('checks the slug with the shared pattern', async () => {
    const values = { ...category, slug: 'Mens Shirts' };
    expect(await errorsOf(categorySchema(testT, { published: false }), values)).toEqual({
      slug: 'slug',
    });
  });

  it('an active attribute needs its Urdu name', async () => {
    const values = {
      code: 'size',
      type: 'SELECT',
      nameEn: 'Size',
      nameUr: '',
      filterDisplay: 'CHECKBOX',
      sortOrder: 0,
      isActive: false,
    };
    expect(await errorsOf(attributeSchema(testT), values)).toEqual({});
    expect(await errorsOf(attributeSchema(testT), { ...values, isActive: true })).toEqual({
      nameUr: 'urduRequired',
    });
    expect(await errorsOf(attributeSchema(testT), { ...values, code: 'Size' })).toEqual({
      code: 'attributeCode',
    });
  });

  it('asks each attribute type for its own value fields', async () => {
    const empty = { code: '', labelEn: '', labelUr: '', colorHex: '', numericValue: null };
    const errors = async (type: AttributeType, values: object) =>
      errorsOf(attributeValueSchema(testT, type), { ...empty, isActive: false, ...values });

    expect(await errors(AttributeType.NUMBER, {})).toEqual({ numericValue: 'required' });
    expect(await errors(AttributeType.NUMBER, { numericValue: 2.5, isActive: true })).toEqual({});
    expect(await errors(AttributeType.NUMBER, { numericValue: 0.1234 })).toEqual({
      numericValue: `decimals ${JSON.stringify({ max: CatalogLimits.NUMERIC_VALUE_DECIMALS })}`,
    });
    const red = { code: 'red', labelEn: 'Red' };
    expect(await errors(AttributeType.SELECT, red)).toEqual({});
    expect(await errors(AttributeType.SELECT, { ...red, isActive: true })).toEqual({
      labelUr: 'urduRequired',
    });
    expect(await errors(AttributeType.COLOR_SWATCH, { ...red, colorHex: 'red' })).toEqual({
      colorHex: 'hexColor',
    });
  });
});
