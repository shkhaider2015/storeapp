import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  amountToCollect,
  type BalanceChoice,
  CouponDecision,
  type CouponProblem,
  CouponType,
  CourierAction,
  EditAccess,
  editBalance,
  ErrorCode,
  InventoryMovementType,
  maskEmail,
  maskPhone,
  maskText,
  type OrderBalanceAction,
  OrderAdminLimits,
  OrderBalanceAction as Balance,
  OrderEditPart,
  orderEditRule,
  OrderStatus,
  PaymentMethod,
  Permission,
  Serviceability,
} from '@storeapp/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import { versionConflict } from '../../../core/http/edit-rules';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import {
  type VariantOffer,
  type VariantOption,
  VariantOffersService,
} from '../../catalog/services/variant-offers.service';
import { CouponsService } from '../../coupons/services/coupons.service';
import { type CourierOption, CouriersService } from '../../couriers/services/couriers.service';
import { City } from '../../geography/entities/city.entity';
import { FulfillmentFlowService } from '../../fulfillment/services/fulfillment-flow.service';
import { FulfillmentIssuesService } from '../../fulfillment/services/fulfillment-issues.service';
import { InventoryService } from '../../inventory/services/inventory.service';
import { priceOrder, type PricingCoupon } from '../../pricing/pricing-engine';
import {
  type AgreedChange,
  BookingChangesService,
} from '../../shipments/services/booking-changes.service';
import { type Shipment } from '../../shipments/entities/shipment.entity';
import { ShippingFeesService } from '../../shipping/services/shipping-fees.service';
import { OrderDiscount } from '../entities/order-discount.entity';
import { type FieldChange, type LineChange, OrderEdit } from '../entities/order-edit.entity';
import { OrderItem } from '../entities/order-item.entity';
import { Order } from '../entities/order.entity';
import { OrderEditedEvent } from '../events/order.events';
import { staffActor } from './admin-order-actions.service';
import { OrderStatusService } from './order-status.service';

/** What staff want to change. Left out = as it is. */
export interface OrderEditRequest {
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
  /** Changed lines only: `itemId` with a new quantity (0 removes it), or a new `variantId`. */
  lines?: { itemId?: string; variantId?: string; quantity: number }[];
  /** Paisa, before a free-shipping coupon; null = the city's rate again. */
  shippingFee?: number | null;
  /** Paisa off by staff, after the coupon; 0 = none. */
  manualDiscount?: number;
  couponDecision?: CouponDecision;
  balanceChoice?: BalanceChoice;
  /** Needed when the new city is not served by the courier chosen at confirmation. */
  courierId?: string;
}

export type LineProblem = typeof ErrorCode.INSUFFICIENT_STOCK;

export interface PlannedLine {
  /** Null for a new line. */
  itemId: string | null;
  variantId: string;
  productId: string;
  sku: string;
  slug: string;
  nameEn: string;
  nameUr: string;
  options: VariantOption[];
  imageId: string | null;
  isReturnable: boolean;
  unitPrice: number;
  compareAtPrice: number | null;
  quantityBefore: number;
  quantity: number;
  subtotal: number;
  discount: number;
  total: number;
  problem: LineProblem | null;
}

export interface Totals {
  subtotal: number;
  discountTotal: number;
  /** Part of `discountTotal`. */
  manualDiscount: number;
  shippingFee: number;
  codFee: number;
  total: number;
}

export interface EditPlan {
  parts: OrderEditPart[];
  /** Back to CONFIRMED, to be picked again. */
  restart: boolean;
  /** NONE unless the order is booked with a courier. */
  courierAction: CourierAction;
  booking: Shipment | null;
  fields: FieldChange[];
  lines: PlannedLine[];
  before: Totals;
  after: Totals;
  couponCode: string | null;
  couponRemoved: boolean;
  couponProblem: CouponProblem | null;
  couponDecisionRequired: boolean;
  balance: { action: OrderBalanceAction; amount: number };
  balanceChoiceRequired: boolean;
  /** The courier chosen at confirmation does not serve the new city. */
  courierRequired: boolean;
  courierOptions: CourierOption[];
  /** Ready to write. */
  orderChanges: Partial<Order>;
  couponAmount: number;
}

interface Loaded {
  order: Order;
  items: OrderItem[];
  discounts: OrderDiscount[];
}

const PII: Record<string, (value: string) => string> = {
  contactName: maskText,
  contactPhoneE164: maskPhone,
  contactEmail: maskEmail,
  shipFullName: maskText,
  shipPhoneE164: maskPhone,
  shipArea: maskText,
  shipAddressLine1: maskText,
  shipAddressLine2: maskText,
  shipLandmark: maskText,
};

const COURIER_WEIGHT: Record<CourierAction, number> = {
  NONE: 0,
  UPDATE: 1,
  REBOOK: 2,
  CANCEL: 3,
};

/**
 * Staff edits of an order (docs/11-workflows.md §6). Everything is recalculated here: prices
 * of the lines as they were sold, new lines at today's price, the coupon on the new lines
 * (dates and limits not checked again), the delivery and COD fees. `preview` shows the result
 * without writing; `apply` writes it, with stock movements, an `order_edits` row and the audit.
 * A booked courier has to agree before anything is written.
 */
@Injectable()
export class OrderEditService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly status: OrderStatusService,
    private readonly offers: VariantOffersService,
    private readonly coupons: CouponsService,
    private readonly shipping: ShippingFeesService,
    private readonly couriers: CouriersService,
    private readonly inventory: InventoryService,
    private readonly bookings: BookingChangesService,
    private readonly flow: FulfillmentFlowService,
    private readonly issues: FulfillmentIssuesService,
  ) {}

  async preview(
    id: string,
    request: OrderEditRequest,
    staff: AuthenticatedStaff,
  ): Promise<EditPlan & { order: Order }> {
    const { manager } = this.dataSource;
    const loaded = await this.load(manager, id, false);
    return { ...(await this.plan(manager, loaded, request, staff)), order: loaded.order };
  }

  async apply(
    id: string,
    request: OrderEditRequest & { version: number; reason: string },
    staff: AuthenticatedStaff,
  ): Promise<OrderEdit> {
    const { manager } = this.dataSource;
    const seen = await this.load(manager, id, false);
    if (seen.order.version !== request.version) throw versionConflict();
    const plan = await this.plan(manager, seen, request, staff);
    assertDecided(plan);
    const changed = Object.assign(new Order(), seen.order, plan.orderChanges);
    return this.bookings.withCourier(
      seen.order,
      plan.booking,
      { action: plan.courierAction, changed },
      staffActor(staff),
      (agreed) =>
        this.tx.run(async (tx) => {
          const loaded = await this.load(tx.manager, id, true);
          if (loaded.order.version !== request.version) throw versionConflict();
          return this.write(tx, loaded, request, staff, agreed);
        }),
    );
  }

  /**
   * The edit that solves a fulfillment issue, in the caller's transaction: the order is locked
   * and ON_HOLD, and the caller sends it back to its picker.
   */
  async applyForIssue(
    tx: Tx,
    id: string,
    request: OrderEditRequest & { reason: string },
    staff: AuthenticatedStaff,
  ): Promise<OrderEdit> {
    return this.write(tx, await this.load(tx.manager, id, true), request, staff, null, true);
  }

  private async write(
    tx: Tx,
    loaded: Loaded,
    request: OrderEditRequest & { reason: string },
    staff: AuthenticatedStaff,
    agreed: AgreedChange | null,
    forIssue = false,
  ): Promise<OrderEdit> {
    const { manager } = tx;
    const { order, items, discounts } = loaded;
    // Again, now that nobody else can change the order.
    const plan = await this.plan(manager, loaded, request, staff);
    assertDecided(plan);
    if (plan.courierAction !== (agreed?.action ?? CourierAction.NONE)) throw versionConflict();
    const itemsChanged = plan.parts.includes(OrderEditPart.ITEMS);
    if (itemsChanged && !forIssue) await this.issues.assertNone(manager, order.id);

    const actor = staffActor(staff);
    const reference = { type: 'ORDER', id: order.id } as const;
    await this.inventory.change(
      tx,
      plan.lines.map((line) => ({
        variantId: line.variantId,
        delta: line.quantityBefore - line.quantity,
      })),
      { type: InventoryMovementType.ORDER_EDIT, actor, reference, reason: request.reason },
    );
    await this.writeLines(manager, order.id, items, plan.lines);
    await this.writeDiscounts(manager, order, discounts, plan, staff.id);

    const phoneBefore = order.contactPhoneE164;
    // save(), not update(): the audit log only sees entity-manager saves.
    await manager.save(Object.assign(order, plan.orderChanges));
    // The booking before the status: a courier's new label may send the order back to packing.
    await this.bookings.record(tx, order, agreed, actor, request.reason, itemsChanged);
    if (plan.restart) {
      await this.flow.restart(tx, order, actor, request.reason);
    } else if (itemsChanged && order.status === OrderStatus.ON_HOLD && !forIssue) {
      await this.flow.itemsChangedOnHold(tx, order, actor);
    }
    const edit = await manager.save(
      manager.create(OrderEdit, {
        orderId: order.id,
        editedBy: staff.id,
        reason: request.reason,
        parts: plan.parts,
        changes: { fields: plan.fields, lines: lineChanges(plan.lines) },
        totalBefore: plan.before.total,
        totalAfter: plan.after.total,
        balanceAction: plan.balance.action,
        balanceAmount: plan.balance.amount,
        restarted: plan.restart,
        courierAction: plan.courierAction,
      }),
    );
    tx.publishAfterCommit(
      new OrderEditedEvent(
        order.id,
        edit.id,
        plan.before.total !== plan.after.total,
        order.contactPhoneE164 !== phoneBefore,
      ),
    );
    return edit;
  }

  private async load(manager: EntityManager, id: string, lock: boolean): Promise<Loaded> {
    const order = lock
      ? await this.status.lock(manager, id)
      : await manager.findOneBy(Order, { id });
    if (!order) throw DomainError.notFound('Order not found');
    // Lock order: the order, its coupon, then the variants (docs/conventions/backend.md).
    if (lock && order.couponCode) await this.coupons.lockByCode(manager, order.couponCode);
    const items = await manager.find(OrderItem, {
      where: { orderId: id },
      order: { position: 'ASC' },
    });
    const discounts = await manager.findBy(OrderDiscount, { orderId: id });
    return { order, items, discounts };
  }

  private async plan(
    manager: EntityManager,
    { order, items, discounts }: Loaded,
    request: OrderEditRequest,
    staff: AuthenticatedStaff,
  ): Promise<EditPlan> {
    const parts = new Set<OrderEditPart>();
    const fields: FieldChange[] = [];
    const orderChanges: Partial<Order> = {};
    const set = <K extends keyof Order>(
      field: K,
      value: Order[K] | undefined,
      part: OrderEditPart,
    ) => {
      if (value === undefined || value === order[field]) return;
      orderChanges[field] = value;
      parts.add(part);
      const mask = PII[field];
      const show = (v: unknown) =>
        v === null || v === undefined ? null : mask ? mask(String(v)) : (v as string | number);
      fields.push({ field, before: show(order[field]), after: show(value) });
    };

    const { contact = {}, recipient = {}, address = {} } = request;
    set('contactName', contact.name, OrderEditPart.CONTACT);
    set('contactPhoneE164', contact.phone, OrderEditPart.CONTACT);
    set('contactEmail', contact.email, OrderEditPart.CONTACT);
    set('shipFullName', recipient.fullName, OrderEditPart.CONTACT);
    set('shipPhoneE164', recipient.phone, OrderEditPart.CONTACT);
    set('shipArea', address.area, OrderEditPart.ADDRESS);
    set('shipAddressLine1', address.addressLine1, OrderEditPart.ADDRESS);
    set('shipAddressLine2', address.addressLine2, OrderEditPart.ADDRESS);
    set('shipLandmark', address.landmark, OrderEditPart.ADDRESS);
    set('shipPostalCode', address.postalCode, OrderEditPart.ADDRESS);
    const cityId = address.cityId ?? order.shipCityId;
    const cityChanged = cityId !== order.shipCityId;
    if (cityChanged) {
      const city = await manager.findOneBy(City, { id: cityId, isActive: true });
      if (!city) throw DomainError.invalidField('address.cityId', 'isIn', 'No such city');
      set('shipCityId', city.id, OrderEditPart.ADDRESS);
      set('shipCityNameEn', city.nameEn, OrderEditPart.ADDRESS);
      set('shipCityNameUr', city.nameUr, OrderEditPart.ADDRESS);
    }

    const lines = await this.planLines(manager, items, request.lines ?? []);
    if (lines.some((line) => line.quantity !== line.quantityBefore)) parts.add(OrderEditPart.ITEMS);

    const manualBefore = discounts.find((d) => d.source === 'MANUAL_ADMIN')?.amount ?? 0;
    const manualDiscount = request.manualDiscount ?? manualBefore;
    if (manualDiscount !== manualBefore) {
      assertMay(staff, Permission.ORDERS_EDIT_DISCOUNT, 'manualDiscount');
      parts.add(OrderEditPart.CHARGES);
    }
    const override =
      request.shippingFee === undefined ? order.shippingFeeOverride : request.shippingFee;
    if (override !== order.shippingFeeOverride) {
      set('shippingFeeOverride', override, OrderEditPart.CHARGES);
    }
    const hasCoupon = order.couponId !== null;
    const removeCoupon = hasCoupon && request.couponDecision === CouponDecision.REMOVE;
    // Taking a coupon off is a discount change, unless the new lines left its minimum behind.
    if (removeCoupon && !(await this.belowMinimum(manager, order, lines))) {
      assertMay(staff, Permission.ORDERS_EDIT_DISCOUNT, 'couponDecision');
    }

    const before = totalsOf(order, manualBefore);
    const priced =
      parts.has(OrderEditPart.ITEMS) ||
      parts.has(OrderEditPart.CHARGES) ||
      cityChanged ||
      removeCoupon;
    let after = before;
    let couponProblem: CouponProblem | null = null;
    let couponAmount = discounts.find((d) => d.source === 'COUPON')?.amount ?? 0;
    if (priced) {
      const coupon =
        hasCoupon && !removeCoupon ? await this.couponFor(manager, order, request) : null;
      const rate =
        override !== null
          ? { fee: override, freeThreshold: null }
          : await this.shipping.rateFor(cityId, manager);
      const offers = await this.offers.find(
        lines.map((line) => line.variantId),
        manager,
      );
      const active = lines.filter((line) => line.quantity > 0);
      const result = priceOrder({
        lines: active.map((line) => ({
          variantId: line.variantId,
          productId: line.productId,
          categoryIds: offers.get(line.variantId)?.categoryIds ?? [],
          unitPrice: line.unitPrice,
          compareAtPrice: line.compareAtPrice,
          quantity: line.quantity,
        })),
        coupon,
        shipping: rate,
        paymentMethod: order.paymentMethod,
        // As charged at checkout: the settings may have changed since.
        codFee: order.codFee,
        manualDiscount,
        now: new Date(),
      });
      const byVariant = new Map(result.lines.map((line) => [line.variantId, line]));
      for (const line of lines) {
        const amounts = line.quantity > 0 ? byVariant.get(line.variantId) : undefined;
        Object.assign(line, {
          subtotal: amounts?.subtotal ?? 0,
          discount: amounts?.discount ?? 0,
          total: amounts?.total ?? 0,
        });
      }
      couponProblem = result.couponProblem;
      const couponDiscount = result.discountTotal - result.manualDiscount;
      couponAmount =
        coupon?.type === CouponType.FREE_SHIPPING ? result.shippingDiscount : couponDiscount;
      after = {
        subtotal: result.subtotal,
        discountTotal: result.discountTotal,
        manualDiscount: result.manualDiscount,
        shippingFee: result.shippingFee ?? 0,
        codFee: result.codFee,
        total: result.total,
      };
      Object.assign(orderChanges, {
        subtotal: after.subtotal,
        discountTotal: after.discountTotal,
        shippingFee: after.shippingFee,
        codFee: after.codFee,
        total: after.total,
      });
      if (removeCoupon) {
        Object.assign(orderChanges, { couponId: null, couponCode: null });
        parts.add(OrderEditPart.CHARGES);
      }
    }
    if (!parts.size) {
      throw new DomainError(ErrorCode.NO_CHANGES, 'Nothing to change', HttpStatus.BAD_REQUEST);
    }

    for (const part of parts) {
      const { access } = orderEditRule(order.status, part);
      if (access === EditAccess.REATTEMPT_ONLY) {
        throw DomainError.conflict(
          ErrorCode.ORDER_EDIT_REATTEMPT_ONLY,
          'The courier has the parcel: correct the address or phone with a delivery re-attempt',
          [{ field: part }],
        );
      }
      if (access !== EditAccess.ALLOWED) {
        throw DomainError.conflict(
          ErrorCode.ORDER_NOT_EDITABLE,
          `This cannot be changed in status ${order.status}`,
          [{ field: part }],
        );
      }
    }

    const couponDecisionRequired =
      couponProblem === ErrorCode.COUPON_MIN_ORDER && request.couponDecision === undefined;
    const balance = priced ? editBalance(order, after.total) : { action: Balance.NONE, amount: 0 };
    const balanceChoiceRequired =
      balance.action === Balance.COLLECT_DIFFERENCE && request.balanceChoice === undefined;

    const { courierRequired, courierOptions } = await this.checkCourier(
      manager,
      order,
      cityId,
      cityChanged,
      request.courierId,
    );
    if (request.courierId && !courierRequired) {
      Object.assign(orderChanges, { selectedCourierId: request.courierId });
    }

    const collectChanged =
      amountToCollect(order) !== amountToCollect({ ...order, total: after.total });
    const booking = await this.bookings.live(manager, order.id);
    let restart = false;
    let courierAction: CourierAction = CourierAction.NONE;
    for (const part of parts) {
      restart ||= orderEditRule(order.status, part).restart;
      // Whatever the order's status is now, the courier has it as it was packed.
      const { courier } = orderEditRule(OrderStatus.PACKING, part);
      const told =
        part === OrderEditPart.CHARGES
          ? collectChanged
          : part !== OrderEditPart.CONTACT ||
            // The courier knows the recipient only, not who ordered.
            'shipFullName' in orderChanges ||
            'shipPhoneE164' in orderChanges;
      const action = booking && told ? courier : CourierAction.NONE;
      if (COURIER_WEIGHT[action] > COURIER_WEIGHT[courierAction]) courierAction = action;
    }
    if (booking) courierAction = await this.bookings.possible(courierAction, booking);

    return {
      parts: Object.values(OrderEditPart).filter((part) => parts.has(part)),
      restart,
      courierAction,
      booking,
      fields,
      lines,
      before,
      after,
      couponCode: order.couponCode,
      couponRemoved: removeCoupon,
      couponProblem,
      couponDecisionRequired,
      balance,
      balanceChoiceRequired,
      courierRequired,
      courierOptions,
      orderChanges,
      couponAmount: removeCoupon ? 0 : couponAmount,
    };
  }

  /** The order's lines with the requested quantities, and the new ones. */
  private async planLines(
    manager: EntityManager,
    items: readonly OrderItem[],
    requested: NonNullable<OrderEditRequest['lines']>,
  ): Promise<PlannedLine[]> {
    const lines: PlannedLine[] = items.map((item) => ({
      itemId: item.id,
      variantId: item.variantId,
      productId: item.productId,
      sku: item.sku,
      slug: item.productSlug,
      nameEn: item.productNameEn,
      nameUr: item.productNameUr,
      options: item.variantOptions,
      imageId: item.imageId,
      isReturnable: item.isReturnable,
      unitPrice: item.unitPrice,
      compareAtPrice: item.compareAtPrice,
      quantityBefore: item.quantity,
      quantity: item.quantity,
      subtotal: item.lineSubtotal,
      discount: item.discountAmount,
      total: item.lineTotal,
      problem: null,
    }));
    const byItem = new Map(lines.map((line) => [line.itemId!, line]));
    const seen = new Set<string>();
    const added: { variantId: string; quantity: number }[] = [];
    for (const change of requested) {
      if (Boolean(change.itemId) === Boolean(change.variantId)) {
        throw DomainError.invalidField('lines', 'isValid', 'Give a line or a variant, not both');
      }
      if (change.itemId) {
        const line = byItem.get(change.itemId);
        if (!line || seen.has(change.itemId)) {
          throw DomainError.invalidField('lines', 'isValid', 'No such line on this order');
        }
        seen.add(change.itemId);
        line.quantity = change.quantity;
      } else if (change.variantId) {
        const taken = lines.some((l) => l.variantId === change.variantId && l.quantity > 0);
        if (taken || added.some((a) => a.variantId === change.variantId)) {
          throw DomainError.invalidField(
            'lines',
            'isUnique',
            'This variant is on the order already: change its quantity',
          );
        }
        if (change.quantity > 0)
          added.push({ variantId: change.variantId, quantity: change.quantity });
      }
    }
    // A line given back its old quantity, or a variant added again, counts as a line too.
    const offers = await this.offers.find(
      [...new Set([...lines.map((l) => l.variantId), ...added.map((a) => a.variantId)])],
      manager,
    );
    for (const { variantId, quantity } of added) {
      const offer = offers.get(variantId);
      if (!offer?.forSale) {
        throw DomainError.invalidField('lines', 'isAvailable', 'This variant is not for sale');
      }
      lines.push(newLine(offer, quantity));
    }
    if (lines.length > OrderAdminLimits.LINES_MAX) {
      throw DomainError.invalidField('lines', 'arrayMaxSize', 'Too many lines');
    }
    if (!lines.some((line) => line.quantity > 0)) {
      throw DomainError.invalidField(
        'lines',
        'arrayNotEmpty',
        'An order needs at least one item; cancel it instead',
      );
    }
    // Stock: what the edit takes on top of what the order already holds, per variant.
    const more = new Map<string, number>();
    for (const line of lines) {
      more.set(
        line.variantId,
        (more.get(line.variantId) ?? 0) + line.quantity - line.quantityBefore,
      );
    }
    for (const line of lines) {
      const needed = more.get(line.variantId) ?? 0;
      const stock = offers.get(line.variantId)?.stock ?? 0;
      if (line.quantity > line.quantityBefore && needed > stock) {
        line.problem = ErrorCode.INSUFFICIENT_STOCK;
      }
    }
    return lines;
  }

  /** As at checkout, minus what an edit does not check again: dates, limits, being switched off. */
  private async couponFor(
    manager: EntityManager,
    order: Order,
    request: OrderEditRequest,
  ): Promise<PricingCoupon | null> {
    const found = await this.coupons.findForOrder(manager, order.couponId!);
    if (!found) return null;
    const { coupon, categoryIds, productIds } = found;
    return {
      ...coupon,
      categoryIds,
      productIds,
      startsAt: null,
      endsAt: null,
      usageLimitTotal: null,
      usageLimitPerCustomer: null,
      usesByCustomer: 0,
      isActive: true,
      minOrderValue: request.couponDecision === CouponDecision.KEEP ? null : coupon.minOrderValue,
    };
  }

  private async belowMinimum(
    manager: EntityManager,
    order: Order,
    lines: readonly PlannedLine[],
  ): Promise<boolean> {
    const found = await this.coupons.findForOrder(manager, order.couponId!);
    const minimum = found?.coupon.minOrderValue ?? null;
    const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
    return minimum !== null && subtotal < minimum;
  }

  /** A new city must be served by the courier chosen at confirmation, or by `courierId`. */
  private async checkCourier(
    manager: EntityManager,
    order: Order,
    cityId: string,
    cityChanged: boolean,
    courierId: string | undefined,
  ): Promise<{ courierRequired: boolean; courierOptions: CourierOption[] }> {
    if (courierId && (!cityChanged || !order.selectedCourierId)) {
      throw DomainError.invalidField(
        'courierId',
        'isEmpty',
        'Choose another courier only when the city changes after confirmation',
      );
    }
    if (!cityChanged || !order.selectedCourierId)
      return { courierRequired: false, courierOptions: [] };
    const cod = order.paymentMethod === PaymentMethod.COD;
    const options = await this.couriers.options(cityId, cod, manager);
    const chosen = options.find(
      (option) => option.courier.id === (courierId ?? order.selectedCourierId),
    );
    if (chosen?.serviceability === Serviceability.SERVED) {
      return { courierRequired: false, courierOptions: options };
    }
    if (courierId) {
      // Throws with the reason.
      await this.couriers.assertServiceable(courierId, cityId, cod, manager);
    }
    return { courierRequired: true, courierOptions: options };
  }

  private async writeLines(
    manager: EntityManager,
    orderId: string,
    items: readonly OrderItem[],
    lines: readonly PlannedLine[],
  ): Promise<void> {
    const byId = new Map(items.map((item) => [item.id, item]));
    let position = items.reduce((max, item) => Math.max(max, item.position), -1);
    for (const line of lines) {
      const amounts = {
        quantity: line.quantity,
        lineSubtotal: line.subtotal,
        discountAmount: line.discount,
        lineTotal: line.total,
      };
      const item = line.itemId ? byId.get(line.itemId) : undefined;
      if (item) {
        const same =
          item.quantity === amounts.quantity &&
          item.lineSubtotal === amounts.lineSubtotal &&
          item.discountAmount === amounts.discountAmount;
        if (!same) await manager.save(Object.assign(item, amounts));
        continue;
      }
      position += 1;
      await manager.save(
        manager.create(OrderItem, {
          orderId,
          position,
          productId: line.productId,
          variantId: line.variantId,
          sku: line.sku,
          productSlug: line.slug,
          productNameEn: line.nameEn,
          productNameUr: line.nameUr,
          variantOptions: line.options,
          imageId: line.imageId,
          isReturnable: line.isReturnable,
          unitPrice: line.unitPrice,
          compareAtPrice: line.compareAtPrice,
          ...amounts,
        }),
      );
    }
  }

  /** Rows are never deleted: a removed coupon or staff discount keeps its row with 0. */
  private async writeDiscounts(
    manager: EntityManager,
    order: Order,
    discounts: readonly OrderDiscount[],
    plan: EditPlan,
    staffId: string,
  ): Promise<void> {
    const coupon = discounts.find((d) => d.source === 'COUPON');
    if (coupon && coupon.amount !== plan.couponAmount) {
      await manager.save(Object.assign(coupon, { amount: plan.couponAmount }));
      if (!plan.couponRemoved) await this.coupons.reprice(manager, order.id, plan.couponAmount);
    }
    if (plan.couponRemoved) await this.coupons.giveBack(manager, order.id);

    const manual = discounts.find((d) => d.source === 'MANUAL_ADMIN');
    const amount = plan.after.manualDiscount;
    if (manual && manual.amount !== amount) {
      await manager.save(Object.assign(manual, { amount, createdBy: staffId }));
    } else if (!manual && amount > 0) {
      await manager.save(
        manager.create(OrderDiscount, {
          orderId: order.id,
          source: 'MANUAL_ADMIN',
          couponId: null,
          code: null,
          type: CouponType.FIXED,
          amount,
          createdBy: staffId,
        }),
      );
    }
  }
}

/** 409 for a choice the screen has to ask staff for first. */
export function assertDecided(plan: EditPlan): void {
  if (plan.couponDecisionRequired) {
    throw DomainError.conflict(
      ErrorCode.DISCOUNT_DECISION_REQUIRED,
      'The order is now below the coupon minimum: keep the discount or remove it',
      [{ field: 'couponDecision' }],
    );
  }
  if (plan.balanceChoiceRequired) {
    throw DomainError.conflict(
      ErrorCode.BALANCE_DECISION_REQUIRED,
      'The paid order now costs more: say how the rest is paid',
      [{ field: 'balanceChoice', amount: plan.balance.amount }],
    );
  }
  if (plan.courierRequired) {
    throw DomainError.conflict(
      ErrorCode.COURIER_NOT_SERVICEABLE,
      'The chosen courier does not deliver to the new city: choose another',
      [{ field: 'courierId' }],
    );
  }
  const short = plan.lines.find((line) => line.problem === ErrorCode.INSUFFICIENT_STOCK);
  if (short) {
    throw DomainError.conflict(ErrorCode.INSUFFICIENT_STOCK, 'Not enough stock', [
      { field: 'lines', variantId: short.variantId },
    ]);
  }
}

function assertMay(staff: AuthenticatedStaff, permission: Permission, field: string): void {
  if (staff.permissions.includes(permission)) return;
  throw new DomainError(
    ErrorCode.FORBIDDEN,
    'You do not have permission to change this',
    HttpStatus.FORBIDDEN,
    [{ field, message: 'Not allowed for your role' }],
  );
}

function totalsOf(order: Order, manualDiscount: number): Totals {
  return {
    subtotal: order.subtotal,
    discountTotal: order.discountTotal,
    manualDiscount,
    shippingFee: order.shippingFee,
    codFee: order.codFee,
    total: order.total,
  };
}

function newLine(offer: VariantOffer, quantity: number): PlannedLine {
  return {
    itemId: null,
    variantId: offer.variantId,
    productId: offer.productId,
    sku: offer.sku,
    slug: offer.slug,
    nameEn: offer.nameEn,
    // Published products have an Urdu name (CLAUDE.md rule 23).
    nameUr: offer.nameUr ?? offer.nameEn,
    options: offer.options,
    imageId: offer.image?.id ?? null,
    isReturnable: offer.isReturnable,
    unitPrice: offer.price,
    compareAtPrice: offer.compareAtPrice,
    quantityBefore: 0,
    quantity,
    subtotal: 0,
    discount: 0,
    total: 0,
    problem: null,
  };
}

function lineChanges(lines: readonly PlannedLine[]): LineChange[] {
  return lines
    .filter((line) => line.quantity !== line.quantityBefore)
    .map((line) => ({
      itemId: line.itemId,
      variantId: line.variantId,
      sku: line.sku,
      before: line.quantityBefore,
      after: line.quantity,
      unitPrice: line.unitPrice,
    }));
}
