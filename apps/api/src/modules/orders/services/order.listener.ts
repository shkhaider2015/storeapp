import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  formatMoney,
  MESSAGE_EVENTS,
  MessageChannel,
  MessageEvent,
  orderMachine,
  OrderStatus,
} from '@storeapp/shared';
import { DataSource, IsNull } from 'typeorm';
import { AppConfig } from '../../../core/config/app-config.service';
import { type StatusChangedEvent } from '../../../core/state-machine/state-machine.service';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { CustomerIdentifierVerifiedEvent } from '../../customers/events/customer-identifier-verified.event';
import { MessagingService } from '../../messaging/services/messaging.service';
import { Order } from '../entities/order.entity';
import { OrderEditedEvent, OrderPlacedEvent } from '../events/order.events';
import { trackingLink } from './admin-order-actions.service';
import { ReservationsService } from './reservations.service';

/** What follows from a committed change of an order. */
@Injectable()
export class OrderListener {
  private readonly logger = new Logger(OrderListener.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly reservations: ReservationsService,
    private readonly messaging: MessagingService,
    private readonly config: AppConfig,
  ) {}

  @OnEvent(OrderPlacedEvent.NAME)
  async onPlaced({ orderId }: OrderPlacedEvent): Promise<void> {
    await this.tell(orderId, MessageEvent.ORDER_CONFIRMATION);
  }

  @OnEvent(`status.changed.${orderMachine.name}`)
  async onStatusChanged(event: StatusChangedEvent<OrderStatus>): Promise<void> {
    const { entityId, from, to } = event;
    // The message first: a lost reservation key costs nothing, a lost message does.
    if (to === OrderStatus.PENDING_CONFIRMATION) {
      await this.tell(entityId, MessageEvent.ORDER_CONFIRMATION);
    } else if (to === OrderStatus.CANCELLED) {
      await this.tell(entityId, MessageEvent.ORDER_CANCELLED);
    }
    if (from === OrderStatus.PENDING_PAYMENT) await this.reservations.end(entityId);
  }

  /** A new total, or the link again for a new contact phone (docs/11-workflows.md §6). */
  @OnEvent(OrderEditedEvent.NAME)
  async onEdited({ orderId, totalChanged, contactPhoneChanged }: OrderEditedEvent): Promise<void> {
    if (totalChanged) await this.tell(orderId, MessageEvent.ORDER_UPDATED);
    else if (contactPhoneChanged) await this.tell(orderId, MessageEvent.ORDER_TRACKING_LINK);
  }

  /** Orders placed as a guest with a phone or email that is now proved (docs/11 §10). */
  @OnEvent(CustomerIdentifierVerifiedEvent.NAME)
  async onIdentifierVerified(event: CustomerIdentifierVerifiedEvent): Promise<void> {
    const { customerId, identifier } = event;
    const contact =
      'email' in identifier
        ? { contactEmail: identifier.email }
        : { contactPhoneE164: identifier.phoneE164 };
    const linked = await this.tx.run(async ({ manager }) => {
      const orders = await manager.find(Order, {
        where: { ...contact, customerId: IsNull() },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      // save(), one by one: the audit log only sees entity-manager saves.
      for (const order of orders) await manager.save(Object.assign(order, { customerId }));
      return orders.length;
    });
    if (linked) this.logger.log({ customerId, linked }, 'Guest orders linked to an account');
  }

  /** By SMS, and by email when the customer gave one and the message has an email. */
  private async tell(
    orderId: string,
    event:
      | typeof MessageEvent.ORDER_CONFIRMATION
      | typeof MessageEvent.ORDER_CANCELLED
      | typeof MessageEvent.ORDER_UPDATED
      | typeof MessageEvent.ORDER_TRACKING_LINK,
  ): Promise<void> {
    const order = await this.dataSource.manager.findOneByOrFail(Order, { id: orderId });
    const { locale, customerId, contactName, contactPhoneE164, contactEmail } = order;
    const values = {
      name: contactName,
      orderNumber: order.orderNumber,
      total: formatMoney(order.total, locale),
      link: trackingLink(this.config.get('WEB_BASE_URL'), order),
    };
    const message = { event, locale, values, customerId, orderId };
    await this.messaging.send({ ...message, channel: MessageChannel.SMS, to: contactPhoneE164 });
    if (contactEmail && MESSAGE_EVENTS[event].channels.includes(MessageChannel.EMAIL)) {
      await this.messaging.send({ ...message, channel: MessageChannel.EMAIL, to: contactEmail });
    }
  }
}
