import { parseRupeeInput, Province, ShippingLimits as L } from '@storeapp/shared';
import * as yup from 'yup';
import { requiredText, rupees, type ValidationT } from './validation';

const upTo = (t: ValidationT, maxPaisa: number) =>
  [
    'tooMuch',
    t('outOfRange'),
    (value: string | undefined) => !value || (parseRupeeInput(value) ?? 0) <= maxPaisa,
  ] as const;

/** A shipping zone; amounts in rupees. */
export function zoneSchema(t: ValidationT) {
  return yup.object({
    name: requiredText(t, L.ZONE_NAME_MAX),
    fee: rupees(t, { optional: false }).test(...upTo(t, L.FEE_MAX)),
    freeShippingThreshold: rupees(t, { optional: true }).test(...upTo(t, L.FREE_THRESHOLD_MAX)),
    isActive: yup.boolean().required(),
    cityIds: yup
      .array(yup.string().required())
      .max(L.ZONE_CITIES_MAX, t('chooseAtMost', { max: L.ZONE_CITIES_MAX }))
      .required(),
  });
}

export function citySchema(t: ValidationT) {
  return yup.object({
    nameEn: requiredText(t, L.CITY_NAME_MAX),
    nameUr: requiredText(t, L.CITY_NAME_MAX),
    province: yup.string().oneOf(Object.values(Province), t('required')).required(t('required')),
    shippingZoneId: yup.string().nullable().defined(),
    isActive: yup.boolean().required(),
    aliases: yup
      .array(
        yup
          .string()
          .trim()
          .required()
          .max(L.CITY_NAME_MAX, t('maxLength', { max: L.CITY_NAME_MAX })),
      )
      .max(L.CITY_ALIASES_MAX, t('chooseAtMost', { max: L.CITY_ALIASES_MAX }))
      .required(),
  });
}

export type ZoneFormValues = yup.InferType<ReturnType<typeof zoneSchema>>;
export interface CityFormValues {
  nameEn: string;
  nameUr: string;
  /** '' until one is chosen. */
  province: Province | '';
  shippingZoneId: string | null;
  isActive: boolean;
  aliases: string[];
}
