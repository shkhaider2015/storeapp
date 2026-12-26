import {
  AddressLimits,
  AdminCancelReason,
  type BalanceChoice,
  CouponDecision,
  CourierLimits,
  CoverageOverride,
  Limits,
  OrderAdminLimits as L,
  OrderNoteKind,
  paisaToRupeeInput,
  parseRupeeInput,
} from '@storeapp/shared';
import { toPkMobile } from '@storeapp/shared/phone';
import * as yup from 'yup';
import { mobile, placeFields } from './customer';
import { optionalText, requiredText, rupees, type ValidationT } from './validation';

/** Staff forms of order administration (docs/11-workflows.md §4, §6). */

export function confirmOrderSchema(t: ValidationT, { flagged }: { flagged: boolean }) {
  return yup.object({
    courierId: yup.string().required(t('required')),
    note: flagged ? requiredText(t, L.NOTE_MAX) : optionalText(t, L.NOTE_MAX),
  });
}

export function adminCancelSchema(t: ValidationT) {
  return yup.object({
    reasonCode: yup
      .string()
      .oneOf(Object.values(AdminCancelReason), t('required'))
      .required(t('required')),
    /** Although the courier did not cancel its booking. */
    force: yup.boolean().default(false),
    note: optionalText(t, L.NOTE_MAX).when(['reasonCode', 'force'], {
      is: (reasonCode: string, force: boolean) => reasonCode === AdminCancelReason.OTHER || force,
      then: (schema) => schema.test('note', t('required'), (value) => Boolean(value?.trim())),
    }),
  });
}

export function holdOrderSchema(t: ValidationT) {
  return yup.object({ note: requiredText(t, L.NOTE_MAX) });
}

export function orderNoteSchema(t: ValidationT) {
  return yup.object({
    kind: yup.string().oneOf(Object.values(OrderNoteKind)).required(t('required')),
    body: optionalText(t, L.NOTE_MAX).when('kind', {
      is: OrderNoteKind.NOTE,
      then: (schema) => schema.test('body', t('required'), (value) => Boolean(value?.trim())),
    }),
  });
}

/** `NONE` clears the override. */
export function coverageOverrideSchema(t: ValidationT) {
  return yup.object({
    override: yup
      .string()
      .oneOf([...Object.values(CoverageOverride), 'NONE'])
      .required(t('required')),
    reason: optionalText(t, CourierLimits.OVERRIDE_REASON_MAX).when('override', {
      is: 'NONE',
      otherwise: (schema) =>
        schema.test('reason', t('required'), (value) => Boolean(value?.trim())),
    }),
  });
}

export interface EditLineValues {
  /** Null for a line added in this edit. */
  itemId: string | null;
  variantId: string;
  sku: string;
  nameEn: string;
  nameUr: string;
  unitPrice: number;
  quantityBefore: number;
  quantity: number;
}

/** As typed: amounts in rupees, empty = none (fee: the rate of the city). */
export interface OrderEditValues {
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  recipientName: string;
  recipientPhone: string;
  cityId: string;
  area: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  postalCode: string;
  lines: EditLineValues[];
  shippingFee: string;
  manualDiscount: string;
  couponDecision: '' | CouponDecision;
  balanceChoice: '' | BalanceChoice;
  courierId: string;
  reason: string;
}

/** What the order is now, in the words of `AdminOrderDto`. */
export interface EditableOrder {
  contact: { name: string; phoneE164: string; email: string | null };
  recipient: { fullName: string; phoneE164: string };
  address: {
    cityId: string;
    area: string | null;
    addressLine1: string;
    addressLine2: string | null;
    landmark: string | null;
    postalCode: string | null;
  };
  lines: (Omit<EditLineValues, 'itemId' | 'quantityBefore'> & { id: string })[];
  amounts: { shippingFeeOverride: number | null; manualDiscount: number };
}

export function orderEditSchema(t: ValidationT) {
  const optionalRupees = () =>
    rupees(t, { optional: true }).test(
      'max',
      t('outOfRange'),
      (value) => !value || (parseRupeeInput(value) ?? 0) <= 1_000_000_000_00,
    );
  return yup.object({
    contactName: requiredText(t, Limits.PERSON_NAME_MAX),
    contactPhone: mobile(t),
    contactEmail: yup
      .string()
      .trim()
      .max(Limits.EMAIL_MAX, t('maxLength', { max: Limits.EMAIL_MAX }))
      .email(t('email')),
    recipientName: requiredText(t, Limits.PERSON_NAME_MAX),
    recipientPhone: mobile(t),
    ...placeFields(t),
    lines: yup
      .array(
        yup.object({
          quantity: yup
            .number()
            .typeError(t('wholeNumber'))
            .integer(t('wholeNumber'))
            .min(0, t('range', { min: 0, max: L.LINE_QUANTITY_MAX }))
            .max(L.LINE_QUANTITY_MAX, t('range', { min: 0, max: L.LINE_QUANTITY_MAX }))
            .required(t('required')),
        }),
      )
      .test('someItem', t('orderNeedsItem'), (lines) =>
        Boolean(lines?.some((line) => line.quantity > 0)),
      )
      .max(L.LINES_MAX, t('tooMany', { max: L.LINES_MAX })),
    shippingFee: optionalRupees(),
    manualDiscount: optionalRupees(),
    reason: requiredText(t, L.REASON_MAX),
  });
}

export function toEditValues(order: EditableOrder): OrderEditValues {
  const { contact, recipient, address, amounts } = order;
  return {
    contactName: contact.name,
    contactPhone: contact.phoneE164,
    contactEmail: contact.email ?? '',
    recipientName: recipient.fullName,
    recipientPhone: recipient.phoneE164,
    cityId: address.cityId,
    area: address.area ?? '',
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2 ?? '',
    landmark: address.landmark ?? '',
    postalCode: address.postalCode ?? '',
    lines: order.lines.map(({ id, ...line }) => ({
      ...line,
      itemId: id,
      quantityBefore: line.quantity,
    })),
    shippingFee:
      amounts.shippingFeeOverride === null ? '' : paisaToRupeeInput(amounts.shippingFeeOverride),
    manualDiscount: amounts.manualDiscount ? paisaToRupeeInput(amounts.manualDiscount) : '',
    couponDecision: '',
    balanceChoice: '',
    courierId: '',
    reason: '',
  };
}

/** A changed line: `itemId` with its new quantity, or a `variantId` to add. */
interface EditLine {
  itemId?: string;
  variantId?: string;
  quantity: number;
}

const text = (value: string) => value.trim();
const orNull = (value: string) => value.trim() || null;

/**
 * Only what differs from the order: the API recalculates from that, and the preview says what
 * the edit changes. The reason and version travel with the save only.
 */
export function toEditRequest(order: EditableOrder, values: OrderEditValues) {
  const request: {
    contact?: { name?: string; phone?: string; email?: string | null };
    recipient?: { fullName?: string; phone?: string };
    address?: {
      cityId?: string;
      area?: string | null;
      addressLine1?: string;
      addressLine2?: string | null;
      landmark?: string | null;
      postalCode?: string | null;
    };
    lines?: EditLine[];
    shippingFee?: number | null;
    manualDiscount?: number;
    couponDecision?: CouponDecision;
    balanceChoice?: BalanceChoice;
    courierId?: string;
  } = {};
  const differs = <T>(now: T, next: T) => (now === next ? undefined : next);

  const contact = {
    name: differs(order.contact.name, text(values.contactName)),
    phone: differs(order.contact.phoneE164, toPkMobile(values.contactPhone) ?? values.contactPhone),
    email: differs(order.contact.email, orNull(values.contactEmail)?.toLowerCase() ?? null),
  };
  if (Object.values(contact).some((v) => v !== undefined)) request.contact = clean(contact);

  const recipient = {
    fullName: differs(order.recipient.fullName, text(values.recipientName)),
    phone: differs(
      order.recipient.phoneE164,
      toPkMobile(values.recipientPhone) ?? values.recipientPhone,
    ),
  };
  if (Object.values(recipient).some((v) => v !== undefined)) request.recipient = clean(recipient);

  const { address } = order;
  const place = {
    cityId: differs(address.cityId, values.cityId),
    area: differs(address.area, orNull(values.area)),
    addressLine1: differs(address.addressLine1, text(values.addressLine1)),
    addressLine2: differs(address.addressLine2, orNull(values.addressLine2)),
    landmark: differs(address.landmark, orNull(values.landmark)),
    postalCode: differs(address.postalCode, orNull(values.postalCode)),
  };
  if (Object.values(place).some((v) => v !== undefined)) request.address = clean(place);

  const lines = values.lines.flatMap((line): EditLine[] => {
    if (line.itemId === null) {
      return line.quantity > 0 ? [{ variantId: line.variantId, quantity: line.quantity }] : [];
    }
    if (line.quantity === line.quantityBefore) return [];
    return [{ itemId: line.itemId, quantity: line.quantity }];
  });
  if (lines.length) request.lines = lines;

  const fee = values.shippingFee.trim() ? parseRupeeInput(values.shippingFee) : null;
  if (fee !== order.amounts.shippingFeeOverride) request.shippingFee = fee;
  const discount = values.manualDiscount.trim() ? (parseRupeeInput(values.manualDiscount) ?? 0) : 0;
  if (discount !== order.amounts.manualDiscount) request.manualDiscount = discount;

  if (values.couponDecision) request.couponDecision = values.couponDecision;
  if (values.balanceChoice) request.balanceChoice = values.balanceChoice;
  if (values.courierId) request.courierId = values.courierId;
  return request;
}

/** Whether the form changes anything at all. */
export function hasEdits(order: EditableOrder, values: OrderEditValues): boolean {
  const { couponDecision, balanceChoice, courierId, ...rest } = toEditRequest(order, values);
  void balanceChoice;
  void courierId;
  return Object.keys(rest).length > 0 || couponDecision === CouponDecision.REMOVE;
}

/** Without the keys that are undefined: they stay as they are. */
function clean<T extends object>(object: T): Partial<{ [K in keyof T]: Exclude<T[K], undefined> }> {
  return Object.fromEntries(Object.entries(object).filter(([, v]) => v !== undefined)) as never;
}

/** Field limits the drawer passes to its inputs. */
export const EDIT_LIMITS = {
  name: Limits.PERSON_NAME_MAX,
  email: Limits.EMAIL_MAX,
  area: AddressLimits.AREA_MAX,
  line: AddressLimits.LINE_MAX,
  landmark: AddressLimits.LANDMARK_MAX,
  reason: L.REASON_MAX,
} as const;
