import { Injectable } from '@nestjs/common';
import {
  businessToday,
  CouponType,
  formatOrderNumber,
  InventoryMovementType,
  type Locale,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '@storeapp/shared';
import type { EntityManager } from 'typeorm';
import { randomToken } from '../../../core/auth/auth.constants';
import { uuidv7 } from '../../../core/database/uuid';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { type Tx } from '../../../core/state-machine/transaction.service';
import { PhoneRiskService } from '../../cod/services/phone-risk.service';
import { CouponsService } from '../../coupons/services/coupons.service';
import { type City } from '../../geography/entities/city.entity';
import { InventoryService } from '../../inventory/services/inventory.service';
import { type Payment } from '../../payments/entities/payment.entity';
import { type Quote } from '../../pricing/pricing.service';
import { type StoreSettings } from '../../settings/store-settings.entity';
import { OrderDiscount } from '../entities/order-discount.entity';
import { OrderItem } from '../entities/order-item.entity';
import { Order } from '../entities/order.entity';
import { OrderPlacedEvent } from '../events/order.events';
import { OrderPaymentsService } from './order-payments.service';
import { OrderRiskService } from './order-risk.service';
import { OrderStatusService } from './order-status.service';

export interface NewOrder {
  /** Priced in this transaction, with every problem already ruled out. */
  quote: Quote;
  customerId: string | null;
  locale: Locale;
  paymentMethod: PaymentMethod;
  contact: { name: string; phoneE164: string; email: string | null };
  address: {
    /** Of whoever is at the door; the contact phone when there is no other. */
    phoneE164: string;
    city: City;
    area: string | null;
    addressLine1: string;
    addressLine2: string | null;
    landmark: string | null;
    postalCode: string | null;
  };
  customerNote: string | null;
  ip: string | null;
  userAgent: string | null;
}

const CURRENCY = 'PKR';

/**
 * Writes an order (docs/11-workflows.md §1 step 4). Runs in the caller's transaction, after
 * the coupon and the variants are locked and priced; everything here holds or nothing does.
 */
@Injectable()
export class OrderPlacementService {
  constructor(
    private readonly status: OrderStatusService,
    private readonly payments: OrderPaymentsService,
    private readonly inventory: InventoryService,
    private readonly coupons: CouponsService,
    private readonly risk: OrderRiskService,
    private readonly phones: PhoneRiskService,
  ) {}

  /** `attempt` is null for cash on delivery; otherwise its page is opened after the commit. */
  async place(
    tx: Tx,
    input: NewOrder,
    settings: StoreSettings,
    actor: Actor,
  ): Promise<{ order: Order; items: OrderItem[]; attempt: Payment | null }> {
    const { manager } = tx;
    const { quote, contact, address } = input;
    const cod = input.paymentMethod === PaymentMethod.COD;
    const coupon = quote.coupon?.coupon ?? null;
    const now = new Date();
    const id = uuidv7();

    // Stock first: selling out is the most likely reason to stop.
    await this.inventory.change(
      tx,
      quote.lines.map((line) => ({ variantId: line.variantId, delta: -line.quantity })),
      { type: InventoryMovementType.SALE, actor, reference: { type: 'ORDER', id } },
    );

    const draft = manager.create(Order, {
      id,
      trackingToken: randomToken(),
      customerId: input.customerId,
      locale: input.locale,
      paymentMethod: input.paymentMethod,
      status: cod ? OrderStatus.PENDING_CONFIRMATION : OrderStatus.PENDING_PAYMENT,
      paymentStatus: cod ? PaymentStatus.COD_PENDING : PaymentStatus.UNPAID,
      contactName: contact.name,
      contactPhoneE164: contact.phoneE164,
      contactEmail: contact.email,
      shipFullName: contact.name,
      shipPhoneE164: address.phoneE164,
      shipCityId: address.city.id,
      shipCityNameEn: address.city.nameEn,
      shipCityNameUr: address.city.nameUr,
      shipArea: address.area,
      shipAddressLine1: address.addressLine1,
      shipAddressLine2: address.addressLine2,
      shipLandmark: address.landmark,
      shipPostalCode: address.postalCode,
      currency: CURRENCY,
      subtotal: quote.subtotal,
      discountTotal: quote.discountTotal,
      shippingFee: quote.shippingFee ?? 0,
      codFee: quote.codFee,
      taxTotal: quote.taxTotal,
      total: quote.total,
      couponId: coupon?.id ?? null,
      couponCode: coupon?.code ?? null,
      reservationExpiresAt: cod
        ? null
        : new Date(now.getTime() + settings.onlinePaymentWindowMinutes * 60_000),
      customerNote: input.customerNote,
      placedIp: input.ip,
      placedUserAgent: input.userAgent,
    });
    Object.assign(draft, await this.risk.assess(manager, draft, settings));
    // Last before the insert: the counter row is locked from here to the commit.
    draft.orderNumber = await this.nextNumber(manager, settings.orderNumberPrefix);
    const order = await manager.save(draft);
    const items = await manager.save(
      quote.lines.map(({ offer, ...line }, position) =>
        manager.create(OrderItem, {
          orderId: id,
          position,
          productId: offer!.productId,
          variantId: line.variantId,
          sku: offer!.sku,
          productSlug: offer!.slug,
          productNameEn: offer!.nameEn,
          // Published products have an Urdu name (CLAUDE.md rule 23).
          productNameUr: offer!.nameUr ?? offer!.nameEn,
          variantOptions: offer!.options,
          imageId: offer!.image?.id ?? null,
          isReturnable: offer!.isReturnable,
          unitPrice: offer!.price,
          compareAtPrice: offer!.compareAtPrice,
          quantity: line.quantity,
          lineSubtotal: line.subtotal,
          discountAmount: line.discount,
          lineTotal: line.total,
        }),
      ),
    );
    if (coupon) {
      const amount =
        coupon.type === CouponType.FREE_SHIPPING ? quote.shippingDiscount : quote.discountTotal;
      await manager.save(
        manager.create(OrderDiscount, {
          orderId: id,
          source: 'COUPON',
          couponId: coupon.id,
          code: coupon.code,
          type: coupon.type,
          amount,
        }),
      );
      await this.coupons.redeem(manager, {
        couponId: coupon.id,
        orderId: id,
        customerId: input.customerId,
        phoneE164: contact.phoneE164,
        discountAmount: amount,
      });
    }
    await this.status.recordPlaced(tx, order, actor);

    if (cod) {
      await this.phones.count(manager, contact.phoneE164, 'placed');
      tx.publishAfterCommit(new OrderPlacedEvent(id));
      return { order, items, attempt: null };
    }
    return { order, items, attempt: await this.payments.createAttempt(tx, order, actor) };
  }

  /** Without gaps: an order that is not placed after all gives its number back. */
  private async nextNumber(manager: EntityManager, prefix: string): Promise<string> {
    const year = Number(businessToday().slice(0, 4));
    const [row] = (await manager.query(
      `INSERT INTO order_number_counters (year, last_value) VALUES ($1, 1)
       ON CONFLICT (year) DO UPDATE SET last_value = order_number_counters.last_value + 1
       RETURNING last_value`,
      [year],
    )) as [{ last_value: number }];
    return formatOrderNumber(prefix, year, row.last_value);
  }
}
