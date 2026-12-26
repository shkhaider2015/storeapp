import {
  type AdminIssueResolution,
  FulfillmentLimits as L,
  ISSUE_RESOLUTION_PERMISSION,
  ADMIN_ISSUE_RESOLUTIONS,
  type MismatchReason,
  OrderAdminLimits,
  type Permission,
  PICK_ISSUE_TYPES,
} from '@storeapp/shared';
import * as yup from 'yup';
import { optionalText, requiredText, type ValidationT, wholeNumber } from './validation';

/** Forms of the warehouse and of courier bookings (docs/11-workflows.md §5). */

export interface PackageValues {
  weightGrams: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
}

export const EMPTY_PACKAGE: PackageValues = {
  weightGrams: null,
  lengthCm: null,
  widthCm: null,
  heightCm: null,
};

export function packagesSchema(t: ValidationT) {
  const side = () => wholeNumber(t, 1, L.PACKAGE_SIDE_CM_MAX);
  return yup.object({
    packages: yup
      .array(
        yup.object({
          weightGrams: wholeNumber(t, 1, L.PACKAGE_WEIGHT_GRAMS_MAX),
          lengthCm: side(),
          widthCm: side(),
          heightCm: side(),
        }),
      )
      .required()
      .min(1, t('required'))
      .max(L.PACKAGES_MAX, t('tooMany')),
  });
}

/** The parcels of an earlier try, or one with the weight the catalog knows. */
export function packageValues(
  earlier: readonly PackageValues[],
  estimatedWeightGrams: number | null,
): PackageValues[] {
  if (!earlier.length) return [{ ...EMPTY_PACKAGE, weightGrams: estimatedWeightGrams }];
  return earlier.map(({ weightGrams, lengthCm, widthCm, heightCm }) => ({
    weightGrams,
    lengthCm,
    widthCm,
    heightCm,
  }));
}

export function pickIssueSchema(t: ValidationT, { max }: { max: number }) {
  return yup.object({
    type: yup.string().oneOf(PICK_ISSUE_TYPES, t('required')).required(t('required')),
    quantity: wholeNumber(t, 1, max),
    note: optionalText(t, L.NOTE_MAX),
  });
}

/** Per line of the task: what is wrong, or '' while nothing is. */
export type MismatchValues = Record<string, MismatchReason | ''>;

/** Only the marked lines are sent. */
export function mismatchItems(reasons: MismatchValues) {
  return Object.entries(reasons).flatMap(([itemId, reason]) =>
    reason ? [{ itemId, reason, note: null }] : [],
  );
}

export function resolveIssueSchema(t: ValidationT) {
  return yup.object({
    resolution: yup.string().oneOf(ADMIN_ISSUE_RESOLUTIONS, t('required')).required(t('required')),
    variantId: yup.string().when('resolution', {
      is: 'SUBSTITUTED',
      then: (schema) => schema.required(t('required')),
    }),
    note: optionalText(t, OrderAdminLimits.REASON_MAX).when('resolution', {
      is: 'WAIT_FOR_RESTOCK',
      then: (schema) => schema.test('note', t('required'), (value) => Boolean(value?.trim())),
    }),
  });
}

/** What this person may decide: some decisions edit or cancel the order. */
export function allowedResolutions(
  has: (permission: Permission) => boolean,
): AdminIssueResolution[] {
  return ADMIN_ISSUE_RESOLUTIONS.filter((resolution) => {
    const needed = ISSUE_RESOLUTION_PERMISSION[resolution];
    return !needed || has(needed);
  });
}

export function cancelShipmentSchema(t: ValidationT) {
  return yup.object({ note: requiredText(t, L.NOTE_MAX) });
}
