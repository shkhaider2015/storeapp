import {
  AttributeType,
  CatalogLimits,
  CATEGORY_BILINGUAL_FIELDS,
  FilterDisplay,
  missingUrduFields,
  Patterns,
} from '@storeapp/shared';
import * as yup from 'yup';
import { optionalText, requiredText, urduText, type ValidationT } from './validation';

const L = CatalogLimits;

/** The "Returns" choice: `inherit` is null in the API (same as the category above). */
export const RETURNABLE_CHOICES = ['inherit', 'yes', 'no'] as const;
export type ReturnableChoice = (typeof RETURNABLE_CHOICES)[number];

export function returnableChoice(value: boolean | null): ReturnableChoice {
  if (value === null) return 'inherit';
  return value ? 'yes' : 'no';
}

/** Create and edit categories. `published`: the record must keep its Urdu text. */
export function categorySchema(t: ValidationT, { published }: { published: boolean }) {
  const urdu = (field: string, max: number) =>
    urduText<object>(
      t,
      max,
      (values) => published && missingUrduFields(values, CATEGORY_BILINGUAL_FIELDS).includes(field),
    );
  return yup.object({
    nameEn: requiredText(t, L.NAME_MAX),
    nameUr: urdu('nameUr', L.NAME_MAX),
    slug: requiredText(t, L.SLUG_MAX).matches(Patterns.SLUG, t('slug')),
    descriptionEn: optionalText(t, L.CATEGORY_DESCRIPTION_MAX),
    descriptionUr: urdu('descriptionUr', L.CATEGORY_DESCRIPTION_MAX),
    seoTitleEn: optionalText(t, L.SEO_TITLE_MAX),
    seoTitleUr: urdu('seoTitleUr', L.SEO_TITLE_MAX),
    seoDescriptionEn: optionalText(t, L.SEO_DESCRIPTION_MAX),
    seoDescriptionUr: urdu('seoDescriptionUr', L.SEO_DESCRIPTION_MAX),
    imageId: yup.string().nullable().defined(),
    returnable: yup.string().oneOf(RETURNABLE_CHOICES).required(t('required')),
    isActive: yup.boolean().required(),
  });
}
export type CategoryFormValues = yup.InferType<ReturnType<typeof categorySchema>>;

/** Create and edit attributes. The API checks the combinations of type, unit and filter. */
export function attributeSchema(t: ValidationT) {
  return yup.object({
    code: requiredText(t, L.CODE_MAX).matches(Patterns.ATTRIBUTE_CODE, t('attributeCode')),
    type: yup.string().oneOf(Object.values(AttributeType)).required(t('required')),
    nameEn: requiredText(t, L.NAME_MAX),
    nameUr: urduText<{ isActive: boolean }>(t, L.NAME_MAX, (values) => values.isActive),
    unit: optionalText(t, L.ATTRIBUTE_UNIT_MAX),
    filterDisplay: yup.string().oneOf(Object.values(FilterDisplay)).required(t('required')),
    sortOrder: yup
      .number()
      .typeError(t('wholeNumber'))
      .required(t('required'))
      .integer(t('wholeNumber'))
      .min(0, t('range', { min: 0, max: L.SORT_ORDER_MAX }))
      .max(L.SORT_ORDER_MAX, t('range', { min: 0, max: L.SORT_ORDER_MAX })),
    isActive: yup.boolean().required(),
  });
}
export type AttributeFormValues = yup.InferType<ReturnType<typeof attributeSchema>>;

export interface AttributeValueFormValues {
  code: string;
  labelEn: string;
  labelUr: string | null;
  colorHex: string;
  numericValue: number | null;
  isActive: boolean;
}

/** A number of a NUMBER attribute, as a value or a specification. */
export function attributeNumber(t: ValidationT) {
  const range = t('range', { min: 0, max: L.NUMERIC_VALUE_MAX });
  const scale = 10 ** L.NUMERIC_VALUE_DECIMALS;
  return yup
    .number()
    .nullable()
    .min(0, range)
    .max(L.NUMERIC_VALUE_MAX, range)
    .test(
      'decimals',
      t('decimals', { max: L.NUMERIC_VALUE_DECIMALS }),
      (value) => value == null || Math.abs(value * scale - Math.round(value * scale)) < 1e-6,
    );
}

/** Create and edit a value; which fields count depends on the attribute's type. */
export function attributeValueSchema(
  t: ValidationT,
  type: AttributeType,
): yup.ObjectSchema<yup.AnyObject> {
  const isActive = yup.boolean().required();
  if (type === AttributeType.NUMBER) {
    return yup.object({
      numericValue: attributeNumber(t).required(t('required')),
      isActive,
    });
  }
  return yup.object({
    code: requiredText(t, L.CODE_MAX).matches(Patterns.ATTRIBUTE_VALUE_CODE, t('valueCode')),
    labelEn: requiredText(t, L.VALUE_LABEL_MAX),
    labelUr: urduText<{ isActive: boolean }>(t, L.VALUE_LABEL_MAX, (values) => values.isActive),
    ...(type === AttributeType.COLOR_SWATCH && {
      colorHex: yup
        .string()
        .trim()
        .required(t('required'))
        .matches(Patterns.HEX_COLOR, t('hexColor')),
    }),
    isActive,
  });
}
