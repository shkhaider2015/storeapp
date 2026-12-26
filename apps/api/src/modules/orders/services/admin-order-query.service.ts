import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  businessDayStart,
  normalizeOrderNumber,
  type OrderStatus,
  OrderTimelineKind,
  type PaymentMethod,
  type PaymentStatus,
  StatusEntityType,
} from '@storeapp/shared';
import { toPkMobile } from '@storeapp/shared/phone';
import { DataSource, In } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { Paginated } from '../../../core/http/paginated';
import { StatusHistory } from '../../../core/state-machine/status-history.entity';
import { type PhoneRiskProfile } from '../../cod/entities/phone-risk-profile.entity';
import { PhoneRiskService } from '../../cod/services/phone-risk.service';
import { type ImageDto } from '../../media/dto/image.dto';
import { ImagesService } from '../../media/services/images.service';
import { Payment } from '../../payments/entities/payment.entity';
import { StaffUser } from '../../staff/entities/staff-user.entity';
import { OrderDiscount } from '../entities/order-discount.entity';
import { OrderEdit } from '../entities/order-edit.entity';
import { OrderItem } from '../entities/order-item.entity';
import { OrderNote } from '../entities/order-note.entity';
import { Order } from '../entities/order.entity';

export interface AdminOrderQuery {
  page: number;
  pageSize: number;
  statuses?: OrderStatus[];
  paymentStatus?: PaymentStatus;
  paymentMethod?: PaymentMethod;
  courierId?: string;
  cityId?: string;
  /** Business days (Asia/Karachi), both included. */
  from?: string;
  to?: string;
  /** Needs a manual review. */
  flagged?: boolean;
  /** Order number, phone, name or email. */
  q?: string;
}

export interface AdminOrderRow {
  order: Order;
  itemCount: number;
}

export interface AdminOrderDetail {
  order: Order;
  items: OrderItem[];
  images: Map<string, ImageDto>;
  discounts: OrderDiscount[];
  payments: Payment[];
  notes: OrderNote[];
  profile: PhoneRiskProfile | null;
}

export type TimelineEntry =
  | {
      kind: typeof OrderTimelineKind.STATUS | typeof OrderTimelineKind.PAYMENT_STATUS;
      at: Date;
      history: StatusHistory;
      actorName: string | null;
    }
  | { kind: typeof OrderTimelineKind.EDIT; at: Date; edit: OrderEdit }
  | { kind: typeof OrderTimelineKind.NOTE; at: Date; note: OrderNote };

/** The queues of the order list, with how many orders wait in each. */
export interface QueueCounts {
  toConfirm: number;
  flagged: number;
  onHold: number;
  bookingFailed: number;
  awaitingPayment: number;
}

const ORDER_NUMBER_LIKE = /^[A-Z]{2,10}-\d{4}(?:-\d{1,6})?$/;

/** Orders as staff see them: everything, customer data included (`orders.view`). */
@Injectable()
export class AdminOrderQueryService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly images: ImagesService,
    private readonly phones: PhoneRiskService,
  ) {}

  /** The newest first. */
  async list(query: AdminOrderQuery): Promise<Paginated<AdminOrderRow>> {
    const { page, pageSize } = query;
    const orders = this.dataSource.manager
      .createQueryBuilder(Order, 'o')
      .leftJoinAndSelect('o.selectedCourier', 'courier')
      .orderBy('o.created_at', 'DESC')
      .addOrderBy('o.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    if (query.statuses?.length) orders.andWhere('o.status IN (:...statuses)', query);
    if (query.paymentStatus) orders.andWhere('o.payment_status = :paymentStatus', query);
    if (query.paymentMethod) orders.andWhere('o.payment_method = :paymentMethod', query);
    if (query.courierId) orders.andWhere('o.selected_courier_id = :courierId', query);
    if (query.cityId) orders.andWhere('o.ship_city_id = :cityId', query);
    if (query.from)
      orders.andWhere('o.created_at >= :start', { start: businessDayStart(query.from) });
    if (query.to) orders.andWhere('o.created_at < :end', { end: businessDayStart(query.to, 1) });
    if (query.flagged !== undefined) {
      orders.andWhere('o.requires_manual_review = :flagged', { flagged: query.flagged });
    }
    const text = query.q?.trim();
    if (text) {
      const phone = toPkMobile(text);
      const number = normalizeOrderNumber(text);
      if (phone) {
        orders.andWhere('(o.contact_phone_e164 = :phone OR o.ship_phone_e164 = :phone)', { phone });
      } else if (ORDER_NUMBER_LIKE.test(number)) {
        orders.andWhere('o.order_number LIKE :number', { number: `${escapeLike(number)}%` });
      } else {
        orders.andWhere(
          '(o.contact_name ILIKE :like OR o.ship_full_name ILIKE :like OR o.contact_email ILIKE :like)',
          { like: `%${escapeLike(text)}%` },
        );
      }
    }
    const [found, total] = await orders.getManyAndCount();
    const counts = found.length
      ? ((await this.dataSource.manager.query(
          `SELECT order_id, sum(quantity)::int AS units FROM order_items
            WHERE order_id = ANY($1::uuid[]) GROUP BY order_id`,
          [found.map((order) => order.id)],
        )) as { order_id: string; units: number }[])
      : [];
    const units = new Map(counts.map((row) => [row.order_id, row.units]));
    return new Paginated(
      found.map((order) => ({ order, itemCount: units.get(order.id) ?? 0 })),
      { page, pageSize, total },
    );
  }

  async queueCounts(): Promise<QueueCounts> {
    const [row] = (await this.dataSource.manager.query(
      `SELECT count(*) FILTER (WHERE status = 'PENDING_CONFIRMATION')::int AS "toConfirm",
              count(*) FILTER (WHERE status = 'PENDING_CONFIRMATION' AND requires_manual_review)::int
                AS flagged,
              count(*) FILTER (WHERE status = 'ON_HOLD')::int AS "onHold",
              count(*) FILTER (WHERE status = 'PENDING_PAYMENT')::int AS "awaitingPayment",
              (SELECT count(*)::int FROM shipments WHERE status = 'BOOKING_FAILED')
                AS "bookingFailed"
         FROM orders
        WHERE status IN ('PENDING_CONFIRMATION', 'ON_HOLD', 'PENDING_PAYMENT')`,
    )) as [QueueCounts];
    return row;
  }

  async get(id: string): Promise<Order> {
    const order = await this.dataSource.manager.findOne(Order, {
      where: { id },
      relations: { selectedCourier: true, confirmer: true },
    });
    if (!order) throw DomainError.notFound('Order not found');
    return order;
  }

  async detail(id: string): Promise<AdminOrderDetail> {
    const order = await this.get(id);
    const { manager } = this.dataSource;
    const items = await manager.find(OrderItem, {
      where: { orderId: id },
      order: { position: 'ASC' },
    });
    const discounts = await manager.findBy(OrderDiscount, { orderId: id });
    const payments = await manager.find(Payment, {
      where: { orderId: id },
      order: { attemptNo: 'DESC' },
    });
    const notes = await manager.find(OrderNote, {
      where: { orderId: id },
      relations: { author: true },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    const images = await this.images.findByIds(
      manager,
      items.map((item) => item.imageId),
    );
    const profile = await this.phones.find(order.contactPhoneE164, manager);
    return { order, items, images, discounts, payments, notes, profile };
  }

  /** Status changes, edits and notes, the oldest first. */
  async timeline(id: string): Promise<TimelineEntry[]> {
    await this.get(id);
    const { manager } = this.dataSource;
    const history = await manager.find(StatusHistory, {
      where: { orderId: id, entityType: StatusEntityType.ORDER },
      order: { id: 'ASC' },
    });
    const edits = await manager.find(OrderEdit, {
      where: { orderId: id },
      relations: { editor: true },
      order: { createdAt: 'ASC' },
    });
    const notes = await manager.find(OrderNote, {
      where: { orderId: id },
      relations: { author: true },
      order: { createdAt: 'ASC' },
    });
    const staffIds = [
      ...new Set(
        history.filter((h) => h.actorType === 'STAFF' && h.actorId).map((h) => h.actorId!),
      ),
    ];
    const staff = staffIds.length ? await manager.findBy(StaffUser, { id: In(staffIds) }) : [];
    const names = new Map(staff.map((user) => [user.id, user.fullName]));
    const entries: TimelineEntry[] = [
      ...history.map((h): TimelineEntry => ({
        kind:
          h.field === 'payment_status'
            ? OrderTimelineKind.PAYMENT_STATUS
            : OrderTimelineKind.STATUS,
        at: h.createdAt,
        history: h,
        actorName: h.actorId ? (names.get(h.actorId) ?? null) : null,
      })),
      ...edits.map((edit): TimelineEntry => ({
        kind: OrderTimelineKind.EDIT,
        at: edit.createdAt,
        edit,
      })),
      ...notes.map((note): TimelineEntry => ({
        kind: OrderTimelineKind.NOTE,
        at: note.createdAt,
        note,
      })),
    ];
    // Stable: what happened in one transaction keeps its order.
    return entries
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => a.entry.at.getTime() - b.entry.at.getTime() || a.index - b.index)
      .map(({ entry }) => entry);
  }
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
