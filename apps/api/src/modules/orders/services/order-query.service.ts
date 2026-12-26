import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  CouponPaymentRestriction,
  type CustomerOrderStatus,
  customerOrderStatus,
  OrderStatus,
  type PaymentAttemptStatus,
  PaymentMethod,
  PaymentStatus,
  StatusEntityType,
} from '@storeapp/shared';
import { DataSource, In, MoreThan } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { Paginated } from '../../../core/http/paginated';
import { StatusHistory } from '../../../core/state-machine/status-history.entity';
import { codProblem } from '../../cod/services/cod-rules';
import { PhoneRiskService } from '../../cod/services/phone-risk.service';
import { Coupon } from '../../coupons/entities/coupon.entity';
import { type ImageDto } from '../../media/dto/image.dto';
import { ImagesService } from '../../media/services/images.service';
import { PaymentAttemptsService } from '../../payments/services/payment-attempts.service';
import { PaymentGateway } from '../../payments/services/payment-gateway.service';
import { SettingsService } from '../../settings/settings.service';
import { OrderItem } from '../entities/order-item.entity';
import { Order } from '../entities/order.entity';

export interface TimelineEntry {
  status: CustomerOrderStatus;
  at: Date;
}

export interface OrderContent {
  order: Order;
  items: OrderItem[];
  images: Map<string, ImageDto>;
}

export interface TrackedOrder extends OrderContent {
  timeline: TimelineEntry[];
}

export interface OrderView extends TrackedOrder {
  lastAttempt: PaymentAttemptStatus | null;
  canPay: boolean;
  canSwitchToCod: boolean;
  codTotal: number;
  canCancel: boolean;
}

/** Statuses in which customers can still cancel by themselves (docs/03-state-machines.md). */
const CANCELLABLE: readonly OrderStatus[] = [
  OrderStatus.PENDING_PAYMENT,
  OrderStatus.PENDING_CONFIRMATION,
];

/** Reads orders for the people who placed them. Who may see one is decided by the caller. */
@Injectable()
export class OrderQueryService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly images: ImagesService,
    private readonly attempts: PaymentAttemptsService,
    private readonly gateway: PaymentGateway,
    private readonly phones: PhoneRiskService,
    private readonly settings: SettingsService,
  ) {}

  async get(id: string): Promise<Order> {
    const order = await this.dataSource.manager.findOneBy(Order, { id });
    if (!order) throw notFound();
    return order;
  }

  findByNumber(orderNumber: string): Promise<Order | null> {
    return this.dataSource.manager.findOneBy(Order, { orderNumber });
  }

  /** With what the customer can do now. */
  async view(order: Order): Promise<OrderView> {
    const [tracked, latest, settings] = await Promise.all([
      this.track(order),
      this.attempts.latest(order.id),
      this.settings.get(),
    ]);
    const payable =
      order.status === OrderStatus.PENDING_PAYMENT &&
      order.paymentStatus !== PaymentStatus.PAID &&
      order.reservationExpiresAt !== null &&
      order.reservationExpiresAt > new Date();
    const online = order.paymentMethod === PaymentMethod.ONLINE;
    const codTotal = online ? order.total + settings.codFee : order.total;
    return {
      ...tracked,
      lastAttempt: latest?.status ?? null,
      canPay: payable && this.gateway.available,
      canSwitchToCod:
        payable &&
        codProblem(settings, {
          amount: codTotal,
          blocked: await this.phones.isBlocked(order.contactPhoneE164),
        }) === null &&
        !(await this.hasOnlineOnlyCoupon(order)),
      codTotal,
      canCancel: CANCELLABLE.includes(order.status),
    };
  }

  /** What the public tracking page needs. */
  async track(order: Order): Promise<TrackedOrder> {
    const { manager } = this.dataSource;
    const [items, history] = await Promise.all([
      // Lines staff removed keep quantity 0; customers do not see them.
      manager.find(OrderItem, {
        where: { orderId: order.id, quantity: MoreThan(0) },
        order: { position: 'ASC' },
      }),
      manager.find(StatusHistory, {
        where: { orderId: order.id, entityType: StatusEntityType.ORDER, field: 'status' },
        order: { id: 'ASC' },
      }),
    ]);
    const images = await this.images.findByIds(
      manager,
      items.map((item) => item.imageId),
    );
    return { order, items, images, timeline: toTimeline(history) };
  }

  async findByToken(trackingToken: string): Promise<TrackedOrder> {
    const order = await this.dataSource.manager.findOneBy(Order, { trackingToken });
    if (!order) throw notFound();
    return this.track(order);
  }

  /** The newest first. */
  async listOf(
    customerId: string,
    { page, pageSize }: { page: number; pageSize: number },
  ): Promise<Paginated<OrderContent>> {
    const { manager } = this.dataSource;
    const [orders, total] = await manager.findAndCount(Order, {
      where: { customerId },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    const items = orders.length
      ? await manager.find(OrderItem, {
          where: { orderId: In(orders.map((order) => order.id)), quantity: MoreThan(0) },
          order: { position: 'ASC' },
        })
      : [];
    const images = await this.images.findByIds(
      manager,
      items.map((item) => item.imageId),
    );
    return new Paginated(
      orders.map((order) => ({
        order,
        items: items.filter((item) => item.orderId === order.id),
        images,
      })),
      { page, pageSize, total },
    );
  }

  private async hasOnlineOnlyCoupon({ couponId }: Order): Promise<boolean> {
    if (!couponId) return false;
    return this.dataSource.manager.existsBy(Coupon, {
      id: couponId,
      paymentMethodRestriction: CouponPaymentRestriction.ONLINE,
    });
  }
}

/** Steps that look the same to the customer are one entry, at the time of the first. */
export function toTimeline(
  history: readonly Pick<StatusHistory, 'toStatus' | 'createdAt'>[],
): TimelineEntry[] {
  const timeline: TimelineEntry[] = [];
  for (const { toStatus, createdAt } of history) {
    const status = customerOrderStatus(toStatus as OrderStatus);
    if (timeline.at(-1)?.status !== status) timeline.push({ status, at: createdAt });
  }
  return timeline;
}

function notFound(): DomainError {
  return DomainError.notFound('Order not found');
}
