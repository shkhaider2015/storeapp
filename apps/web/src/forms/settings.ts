import {
  Limits,
  parseRupeeInput,
  Patterns,
  SettingsLimits as L,
  SLA_ORDER_STATUSES,
  type SlaOrderStatus,
} from '@storeapp/shared';
import * as yup from 'yup';
import { optionalText, requiredText, type ValidationT } from './validation';

/** Rupees typed by staff; the form sends paisa (parseRupeeInput). */
function rupees(t: ValidationT, { optional }: { optional: boolean }) {
  const base = yup.string().trim();
  return (optional ? base : base.required(t('required'))).test(
    'rupees',
    t('money'),
    (value) => !value || parseRupeeInput(value) !== null,
  );
}

function wholeNumber(t: ValidationT, min: number, max: number) {
  return yup
    .number()
    .typeError(t('wholeNumber'))
    .required(t('required'))
    .integer(t('wholeNumber'))
    .min(min, t('range', { min, max }))
    .max(max, t('range', { min, max }));
}

/** Operational settings (`UpdateOperationalSettingsDto`); amounts in rupees. */
export function operationalSchema(t: ValidationT) {
  const sla = Object.fromEntries(
    SLA_ORDER_STATUSES.map((status) => [
      status,
      yup
        .number()
        .typeError(t('wholeNumber'))
        .integer(t('wholeNumber'))
        .min(1, t('min', { min: 1 }))
        .nullable(),
    ]),
  ) as Record<SlaOrderStatus, yup.NumberSchema<number | null | undefined>>;

  return yup.object({
    defaultShippingFee: rupees(t, { optional: false }),
    freeShippingThreshold: rupees(t, { optional: true }),
    maxDeliveryAttempts: wholeNumber(t, L.MAX_DELIVERY_ATTEMPTS_MIN, L.MAX_DELIVERY_ATTEMPTS_MAX),
    codEnabled: yup.boolean().required(),
    codFee: rupees(t, { optional: false }),
    codMaxOrderValue: rupees(t, { optional: true }).test(
      'positive',
      t('min', { min: 1 }),
      (value) => !value || (parseRupeeInput(value) ?? 0) > 0,
    ),
    codAutoCancelHours: wholeNumber(t, 1, L.COD_AUTO_CANCEL_HOURS_MAX),
    returnWindowDays: wholeNumber(t, 0, L.RETURN_WINDOW_DAYS_MAX),
    lowStockDefault: wholeNumber(t, 0, L.LOW_STOCK_MAX),
    stageSlaMinutes: yup.object(sla),
  });
}

function optionalMatch(t: ValidationT, pattern: RegExp, key: Parameters<ValidationT>[0]) {
  return yup
    .string()
    .trim()
    .matches(pattern, { message: t(key), excludeEmptyString: true });
}

/** Store settings without the theme (`UpdateStoreSettingsDto`, SUPER_ADMIN). */
export function storeSchema(t: ValidationT) {
  return yup.object({
    brandNameEn: requiredText(t, L.BRAND_NAME_MAX),
    brandNameUr: requiredText(t, L.BRAND_NAME_MAX),
    defaultLocale: yup.string().required(t('required')),
    contactEmail: yup
      .string()
      .trim()
      .email(t('email'))
      .max(Limits.EMAIL_MAX, t('maxLength', { max: Limits.EMAIL_MAX })),
    contactPhoneE164: optionalMatch(t, Patterns.E164, 'phone'),
    whatsappE164: optionalMatch(t, Patterns.E164, 'phone'),
    addressEn: optionalText(t, L.ADDRESS_MAX),
    addressUr: optionalText(t, L.ADDRESS_MAX),
    orderNumberPrefix: yup
      .string()
      .trim()
      .required(t('required'))
      .matches(Patterns.ORDER_NUMBER_PREFIX, t('orderNumberPrefix')),
    onlinePaymentWindowMinutes: wholeNumber(t, L.TIMER_MINUTES_MIN, L.TIMER_MINUTES_MAX),
    checkoutReservationMinutes: wholeNumber(t, L.TIMER_MINUTES_MIN, L.TIMER_MINUTES_MAX),
    ga4MeasurementId: optionalMatch(t, Patterns.GA4_MEASUREMENT_ID, 'ga4MeasurementId'),
    metaPixelId: optionalMatch(t, Patterns.META_PIXEL_ID, 'metaPixelId'),
    socialLinks: yup
      .array(
        yup.object({
          network: yup
            .string()
            .trim()
            .required(t('required'))
            .matches(Patterns.SOCIAL_NETWORK, t('socialNetwork')),
          url: yup
            .string()
            .trim()
            .required(t('required'))
            .max(L.URL_MAX, t('maxLength', { max: L.URL_MAX }))
            .test('https', t('httpsUrl'), (value) => isHttpsUrl(value)),
        }),
      )
      .max(L.SOCIAL_LINKS_MAX, t('chooseAtMost', { max: L.SOCIAL_LINKS_MAX }))
      .test('unique', t('duplicateNetwork'), (rows) => {
        const names = (rows ?? []).map((row) => row.network?.trim());
        return new Set(names).size === names.length;
      })
      .required(),
  });
}

function isHttpsUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export type OperationalFormValues = yup.InferType<ReturnType<typeof operationalSchema>>;
export type StoreFormValues = yup.InferType<ReturnType<typeof storeSchema>>;
